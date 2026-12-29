<?php

namespace App\Services;

use App\Enums\ClearanceStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentSource;
use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Support\CustomerReportFilters;
use Illuminate\Support\Collection;

/**
 * The customer's statement, as the office writes it by hand: one row per day
 * with what they got, what it came to, what they paid and what they then owed.
 * The page and the PDF both show exactly this.
 *
 * The balance is always the whole account, whatever is filtered: it is what
 * the customer really owed at the end of that day.
 */
class CustomerStatementService
{
    /** Every column in the order it is shown, with its heading. */
    public const array COLUMNS = [
        'date' => 'Date',
        'order' => 'Order',
        'items' => 'Items',
        'weight' => 'Weight',
        'rate' => 'Rate',
        'discount' => 'Discount',
        'dead' => 'Dead birds',
        'item_amount' => 'Item amount',
        'amount' => 'Amount',
        'payment' => 'Payment',
        'balance' => 'Balance',
        'method' => 'Paid by',
        'receipt' => 'Receipt',
        'taken_by' => 'Taken by',
        'driver' => 'Driver',
        'note' => 'Note',
    ];

    /** The statement makes no sense without these, so they cannot be hidden. */
    public const array ALWAYS = ['date', 'items', 'amount', 'payment', 'balance'];

    /**
     * @return array{opening: float, closing: float, amount: float, payment: float, rows: list<array<string, mixed>>}
     */
    public function statement(Customer $customer, CustomerReportFilters $filters): array
    {
        $type = $filters->type;
        $day = fn (string $column) => fn ($row) => substr((string) $row->{$column}, 0, 10);

        $orders = $filters->orders($customer)
            ->whereIn('status', OrderStatus::delivered())
            ->with(['items' => fn ($q) => $q->when($type, fn ($q) => $q->where('poultry_type', $type))->orderBy('id'), 'trip.driver', 'trip.vehicle'])
            ->orderBy('id')->get()->groupBy($day('delivery_date'));
        $payments = $filters->payments($customer)->with('collector')->orderBy('id')->get()->groupBy($day('paid_on'));

        $opening = $this->balanceBefore($customer, $filters->from);
        $changes = $this->changes($customer, $filters);
        $balance = $opening;
        $rows = [];

        foreach ($changes as $date => $change) {
            $balance = round($balance + $change, 2);
            $delivered = $orders[$date] ?? collect();
            $paid = $payments[$date] ?? collect();

            if ($delivered->isEmpty() && $paid->isEmpty()) {
                continue;
            }

            $rows[] = [
                'date' => $date,
                'amount' => $delivered->isEmpty() ? null : round($delivered->sum(
                    fn (Order $o) => $type ? (float) $o->items->sum('amount') : (float) $o->total_amount,
                ), 2),
                'payment' => $paid->isEmpty() ? null : round((float) $paid->sum('amount'), 2),
                'balance' => $balance,
                'lines' => [...$this->orderLines($delivered), ...$this->paymentLines($paid), 'note' => $this->notes($delivered, $paid)],
            ];
        }

        return [
            'opening' => $opening,
            'closing' => $balance,
            'amount' => round(array_sum(array_column($rows, 'amount')), 2),
            'payment' => round(array_sum(array_column($rows, 'payment')), 2),
            'rows' => $rows,
        ];
    }

    private function balanceBefore(Customer $customer, string $date): float
    {
        return round((float) $customer->opening_balance
            + (float) $customer->orders()->where('delivery_date', '<', $date)->sum('total_amount')
            - (float) $customer->payments()->where('paid_on', '<', $date)->sum('amount'), 2);
    }

    /**
     * How much the whole account went up or down on each day with a delivery
     * or a payment, first day first.
     *
     * @return array<string, float>
     */
    private function changes(Customer $customer, CustomerReportFilters $filters): array
    {
        $range = [$filters->from, $filters->to];
        $changes = [];

        foreach ($customer->orders()->whereBetween('delivery_date', $range)->whereIn('status', OrderStatus::delivered())->get(['delivery_date', 'total_amount']) as $order) {
            $date = substr($order->delivery_date, 0, 10);
            $changes[$date] = ($changes[$date] ?? 0) + (float) $order->total_amount;
        }

        foreach ($customer->payments()->whereBetween('paid_on', $range)->get(['paid_on', 'amount']) as $payment) {
            $date = substr($payment->paid_on, 0, 10);
            $changes[$date] = ($changes[$date] ?? 0) - (float) $payment->amount;
        }

        ksort($changes);

        return $changes;
    }

    /**
     * One line per item in the item columns, so they line up beside each other.
     *
     * @param  Collection<int, Order>  $orders
     * @return array<string, list<string>>
     */
    private function orderLines(Collection $orders): array
    {
        $lines = ['order' => [], 'items' => [], 'weight' => [], 'rate' => [], 'discount' => [], 'dead' => [], 'item_amount' => [], 'driver' => []];

        foreach ($orders as $order) {
            $lines['order'][] = $order->number();

            if ($order->trip !== null) {
                $lines['driver'][] = implode(' · ', array_filter([$order->trip->driver?->name, $order->trip->vehicle?->plate_number]));
            }

            foreach ($order->items as $item) {
                $type = $item->poultry_type;
                // A bill typed by hand has its own rate, and no discount comes off it.
                $manual = $order->manual_amount !== null;
                $rate = $manual ? $order->billedRate($item) : $item->rate;

                $lines['items'][] = __($type->label()).' '.$this->number((float) $type->toTrade($item->delivered_quantity)).' '.__($type->tradeUnit()->short());
                $lines['weight'][] = $type === PoultryType::Layer ? '-' : $this->weight($item, $item->delivered_quantity);
                $lines['rate'][] = $rate === null ? '-' : $this->number((float) $type->rateToTrade($rate), 2);
                $lines['discount'][] = $manual || (float) $item->discount <= 0 ? '-' : $this->number((float) $type->rateToTrade($item->discount), 2);
                $lines['dead'][] = (float) $item->dead_quantity > 0 ? $this->weight($item, $item->dead_quantity) : '-';
                $lines['item_amount'][] = $this->number((float) $item->amount, 2);
            }
        }

        $lines['driver'] = array_values(array_unique(array_filter($lines['driver'])));

        return $lines;
    }

    /**
     * One line per receipt (one receipt can be spread over many orders).
     *
     * @param  Collection<int, Payment>  $payments
     * @return array<string, list<string>>
     */
    private function paymentLines(Collection $payments): array
    {
        $receipts = $payments->groupBy('receipt');
        $lines = ['method' => [], 'receipt' => [], 'taken_by' => []];

        foreach ($receipts as $receipt => $parts) {
            /** @var Payment $payment */
            $payment = $parts->first();

            $lines['method'][] = __($payment->method->label())
                .($receipts->count() > 1 ? ' '.$this->number((float) $parts->sum('amount'), 2) : '')
                .($payment->status === ClearanceStatus::Pending ? ' ('.__($payment->status->label()).')' : '');
            $lines['receipt'][] = (string) $receipt;
            $lines['taken_by'][] = $payment->source === PaymentSource::Delivery
                ? __('Driver, at delivery')
                : ($payment->collector->name ?? __('Cashier'));
        }

        return $lines;
    }

    /**
     * @param  Collection<int, Order>  $orders
     * @param  Collection<int, Payment>  $payments
     * @return list<string>
     */
    private function notes(Collection $orders, Collection $payments): array
    {
        return array_values($orders->flatMap(fn (Order $o) => [$o->note, $o->dead_note])
            ->concat($payments->pluck('note'))
            ->filter()->unique()->all());
    }

    private function weight(OrderItem $item, float|string|null $quantity): string
    {
        return $this->number((float) $item->weightOf($quantity)).' '.__($item->poultry_type->baseUnit()->short());
    }

    /** 1500.50 -> "1,500.5" */
    private function number(float $value, int $decimals = 3): string
    {
        return rtrim(rtrim(number_format($value, $decimals), '0'), '.');
    }
}
