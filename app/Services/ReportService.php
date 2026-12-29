<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PaymentSource;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\StockMovement;
use App\Models\Vendor;
use App\Support\CustomerReportFilters;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * The settlement reports. Two questions are kept strictly apart:
 *   1. what did we deliver in this period, and how much of it was paid on the spot?
 *   2. what money did the cashier collect in this period for earlier deliveries?
 */
class ReportService
{
    public function __construct(private readonly StockService $stock) {}

    /**
     * Everything one customer had from us between two dates: every order with
     * what was in it, what it came to, what was paid and what is still owed;
     * the money received from them; and their account balance.
     *
     * With a poultry type, only orders with that type are listed and only that
     * type's lines count. An order's payments are then shared between its
     * types in proportion to their amounts, so bought = paid + owed still holds.
     * The account (brought forward, received, balance) always covers everything,
     * whatever else is chosen in $filters.
     *
     * @return array<string, mixed>
     */
    public function customerReport(Customer $customer, string $from, string $to, ?PoultryType $type = null, ?CustomerReportFilters $filters = null): array
    {
        $filters ??= new CustomerReportFilters($from, $to, $type);

        $orders = $filters->orders($customer)
            ->with(['items' => fn ($q) => $q->when($type, fn ($q) => $q->where('poultry_type', $type))->orderBy('id')])
            ->withSum(['payments as collected_at_delivery' => fn ($q) => $q->where('source', PaymentSource::Delivery)], 'amount')
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderBy('delivery_date')
            ->orderBy('id')
            ->get();

        $byType = [];

        $rows = $orders->map(function (Order $order) use (&$byType): array {
            $delivered = $order->status->isDelivered();
            $orderTotal = (float) $order->total_amount;
            $amount = $delivered ? round((float) $order->items->sum('amount'), 2) : 0.0;
            // This order's share of what was paid on it (all of it when no type is chosen).
            $share = $orderTotal > 0 ? min(1, $amount / $orderTotal) : 0;
            $paid = round((float) $order->paid_amount * $share, 2);

            $items = $order->items->map(function (OrderItem $item) use ($order, $delivered, &$byType): array {
                $key = $item->poultry_type->value;
                $byType[$key] ??= ['poultry_type' => $key, 'quantity' => 0.0, 'weight' => 0.0, 'amount' => 0.0, 'orders' => 0];

                if ($delivered) {
                    $byType[$key]['quantity'] += (float) $item->delivered_quantity;
                    // On the customer's scale: each order has its own kg per maund.
                    $byType[$key]['weight'] += (float) $item->weightOf($item->delivered_quantity);
                    $byType[$key]['amount'] += (float) $item->amount;
                    $byType[$key]['orders']++;
                }

                return [
                    'poultry_type' => $key,
                    'ordered_quantity' => (float) $item->quantity,
                    'delivered_quantity' => $item->delivered_quantity === null ? null : (float) $item->delivered_quantity,
                    'rate' => $item->rate === null ? null : (float) $item->rate,
                    'discount' => (float) $item->discount,
                    'net_rate' => $item->rate === null ? null : $order->billedRate($item),
                    'amount' => (float) $item->amount,
                ];
            })->values()->all();

            return [
                'order_id' => $order->id,
                'number' => $order->number(),
                'delivery_date' => $order->delivery_date,
                'status' => $order->status->value,
                'status_label' => $order->status->label(),
                'delivered' => $delivered,
                'items' => $items,
                'amount' => $amount,
                'paid' => $paid,
                'paid_at_delivery' => round(min($paid, (float) $order->getAttribute('collected_at_delivery') * $share), 2),
                'owed' => $delivered ? max(0, round($amount - $paid, 2)) : 0.0,
                'note' => $order->note,
                'failure_reason' => $order->failure_reason,
            ];
        })->values()->all();

        $types = collect(PoultryType::cases())
            ->filter(fn (PoultryType $t) => ($byType[$t->value]['orders'] ?? 0) > 0)
            ->map(fn (PoultryType $t) => [
                ...$byType[$t->value],
                'quantity' => round($byType[$t->value]['quantity'], 2),
                'amount' => round($byType[$t->value]['amount'], 2),
                'average_rate' => $byType[$t->value]['quantity'] > 0
                    ? round($byType[$t->value]['amount'] / $byType[$t->value]['quantity'], 4)
                    : null,
            ])
            ->values()->all();

        $payments = $filters->payments($customer)
            ->with('order', 'collector')
            ->orderBy('paid_on')
            ->orderBy('id')
            ->get()
            ->map(fn (Payment $payment): array => [
                'payment_id' => $payment->id,
                'paid_on' => $payment->paid_on,
                'receipt' => $payment->receipt,
                'order_number' => $payment->order?->number(),
                'amount' => (float) $payment->amount,
                'method' => $payment->method->label(),
                'source' => $payment->source->value,
                'collected_by' => $payment->collector?->name,
                'note' => $payment->note,
            ])
            ->values()
            ->all();

        $delivered = array_filter($rows, fn (array $row) => $row['delivered']);

        // The account, all types: what was owed before the first day, and after the last.
        $billedBefore = (float) $customer->orders()->where('delivery_date', '<', $from)->sum('total_amount');
        $paidBefore = (float) $customer->payments()->where('paid_on', '<', $from)->sum('amount');
        $broughtForward = round((float) $customer->opening_balance + $billedBefore - $paidBefore, 2);
        $billed = round((float) $customer->orders()->whereBetween('delivery_date', [$from, $to])->sum('total_amount'), 2);
        $received = round((float) $customer->payments()->whereBetween('paid_on', [$from, $to])->sum('amount'), 2);

        return [
            'customer' => [
                'id' => $customer->id,
                'name' => $customer->name,
                'phone_display' => $customer->phoneDisplay(),
                'area' => $customer->area,
                'address' => $customer->address,
                'is_active' => $customer->is_active,
            ],
            'rows' => $rows,
            'types' => $types,
            'payments' => $payments,
            'totals' => [
                'orders' => count($rows),
                'delivered_orders' => count($delivered),
                'not_delivered_orders' => count($rows) - count($delivered),
                'amount' => round(array_sum(array_column($delivered, 'amount')), 2),
                'paid' => round(array_sum(array_column($delivered, 'paid')), 2),
                'paid_at_delivery' => round(array_sum(array_column($delivered, 'paid_at_delivery')), 2),
                'owed' => round(array_sum(array_column($delivered, 'owed')), 2),
                // The payments listed here; all of them are in the account below.
                'received' => round(array_sum(array_column($payments, 'amount')), 2),
            ],
            'account' => [
                'brought_forward' => $broughtForward,
                'billed' => $billed,
                'received' => $received,
                'closing' => round($broughtForward + $billed - $received, 2),
                'now' => $customer->balance(),
            ],
        ];
    }

    /**
     * Report 1: customer delivery settlement. One row per delivery.
     *
     * @return array{rows: array<int, array<string, mixed>>, totals: array<string, float|int>}
     */
    public function deliverySettlement(string $from, string $to): array
    {
        $orders = Order::query()
            ->with('customer', 'items', 'trip.driver', 'trip.vehicle')
            ->withSum(['payments as collected_at_delivery' => fn ($q) => $q->where('source', PaymentSource::Delivery)], 'amount')
            ->whereBetween('delivery_date', [$from, $to])
            ->whereIn('status', [...OrderStatus::delivered(), OrderStatus::Failed])
            ->orderBy('delivery_date')
            ->byCustomerRoute()
            ->orderBy('id')
            ->get();

        $rows = $orders->map(function (Order $order): array {
            $atDelivery = round((float) $order->getAttribute('collected_at_delivery'), 2);

            return [
                'order_id' => $order->id,
                'number' => $order->number(),
                'delivery_date' => $order->delivery_date,
                'customer' => $order->customer->name,
                'customer_phone' => $order->customer->phoneDisplay(),
                'area' => $order->customer->area,
                'items' => $order->items->map(fn (OrderItem $item) => [
                    'poultry_type' => $item->poultry_type->value,
                    'quantity' => (float) $item->delivered_quantity,
                    'rate' => (float) $item->rate,
                    'amount' => (float) $item->amount,
                ])->values()->all(),
                'total_amount' => (float) $order->total_amount,
                'collected_at_delivery' => $atDelivery,
                // Left unpaid when the driver drove away.
                'outstanding_at_delivery' => max(0, round((float) $order->total_amount - $atDelivery, 2)),
                // Still unpaid today (after any later collections).
                'outstanding_now' => $order->outstanding(),
                'status' => $order->status->value,
                'status_label' => $order->status->label(),
                'driver' => $order->trip?->driver->name,
                'vehicle' => $order->trip?->vehicle->plate_number,
            ];
        })->values()->all();

        return [
            'rows' => $rows,
            'totals' => [
                'deliveries' => count($rows),
                'total_amount' => round(array_sum(array_column($rows, 'total_amount')), 2),
                'collected_at_delivery' => round(array_sum(array_column($rows, 'collected_at_delivery')), 2),
                'outstanding_at_delivery' => round(array_sum(array_column($rows, 'outstanding_at_delivery')), 2),
                'outstanding_now' => round(array_sum(array_column($rows, 'outstanding_now')), 2),
            ],
        ];
    }

    /**
     * Report 2: payments the cashier collected for earlier deliveries. One row per payment.
     *
     * @return array{rows: array<int, array<string, mixed>>, totals: array<string, float|int>}
     */
    public function collectionSettlement(string $from, string $to): array
    {
        $rows = Payment::query()
            ->with('customer', 'order', 'collector')
            ->where('source', PaymentSource::Collection)
            ->whereBetween('paid_on', [$from, $to])
            ->orderBy('paid_on')
            ->byCustomerRoute()
            ->orderBy('id')
            ->get()
            ->map(fn (Payment $payment): array => [
                'payment_id' => $payment->id,
                'receipt' => $payment->receipt,
                'customer' => $payment->customer->name,
                'customer_phone' => $payment->customer->phoneDisplay(),
                'order_number' => $payment->order?->number(),
                // Null = opening balance or advance, not one delivery.
                'delivery_date' => $payment->order?->delivery_date,
                'balance_before' => (float) $payment->balance_before,
                'amount' => (float) $payment->amount,
                'balance_after' => (float) $payment->balance_after,
                'collection_date' => $payment->paid_on,
                'method' => $payment->method->label(),
                'collected_by' => $payment->collector?->name,
                'note' => $payment->note,
            ])
            ->values()
            ->all();

        return [
            'rows' => $rows,
            'totals' => [
                'payments' => count($rows),
                'amount' => round(array_sum(array_column($rows, 'amount')), 2),
                'customers' => count(array_unique(array_column($rows, 'customer'))),
            ],
        ];
    }

    /**
     * Purchases, sales, collections and estimated profit for a period,
     * plus where the business stands right now.
     *
     * @return array<string, mixed>
     */
    public function summary(string $from, string $to): array
    {
        $delivered = Order::query()->whereBetween('delivery_date', [$from, $to])->whereIn('status', OrderStatus::delivered());

        $sold = OrderItem::query()
            ->selectRaw('poultry_type as kind, SUM(delivered_quantity) as quantity, SUM(amount) as amount')
            ->whereIn('order_id', (clone $delivered)->select('id'))
            ->groupBy('poultry_type')
            ->toBase()->get()->keyBy('kind');

        $bought = Purchase::query()
            ->selectRaw('poultry_type as kind, SUM(quantity) as quantity, SUM(amount) as amount')
            ->whereBetween('purchase_date', [$from, $to])
            ->groupBy('poultry_type')
            ->toBase()->get()->keyBy('kind');

        $lost = StockMovement::query()
            ->selectRaw('poultry_type as kind, SUM(quantity) as quantity')
            ->where('type', StockMovementType::Loss)
            ->whereBetween('movement_date', [$from, $to])
            ->groupBy('poultry_type')
            ->toBase()->pluck('quantity', 'kind');

        $profit = 0.0;

        $types = collect(PoultryType::cases())->map(function (PoultryType $type) use ($sold, $bought, $lost, &$profit): array {
            $soldQty = (float) ($sold[$type->value]->quantity ?? 0);
            $soldAmount = (float) ($sold[$type->value]->amount ?? 0);
            $boughtQty = (float) ($bought[$type->value]->quantity ?? 0);
            $boughtAmount = (float) ($bought[$type->value]->amount ?? 0);

            // Cost of what was sold: the period's average buying rate, or the last known one.
            $buyRate = $boughtQty > 0 ? $boughtAmount / $boughtQty : ($this->stock->unitCost($type) ?? 0.0);
            $typeProfit = $soldAmount - $soldQty * $buyRate;
            $profit += $typeProfit;

            return [
                'poultry_type' => $type->value,
                'bought_quantity' => round($boughtQty, 2),
                'bought_amount' => round($boughtAmount, 2),
                'buy_rate' => round($buyRate, 4),
                'sold_quantity' => round($soldQty, 2),
                'sold_amount' => round($soldAmount, 2),
                'sell_rate' => $soldQty > 0 ? round($soldAmount / $soldQty, 4) : null,
                'lost_quantity' => round((float) ($lost[$type->value] ?? 0), 2),
                'profit' => round($typeProfit),
            ];
        })->values()->all();

        $collections = Payment::query()->whereBetween('paid_on', [$from, $to]);

        return [
            'from' => $from,
            'to' => $to,
            'purchases' => round((float) Purchase::query()->whereBetween('purchase_date', [$from, $to])->sum('amount'), 2),
            'sales' => round((float) (clone $delivered)->sum('total_amount'), 2),
            'deliveries' => (clone $delivered)->count(),
            'collected_at_delivery' => round((float) (clone $collections)->where('source', PaymentSource::Delivery)->sum('amount'), 2),
            'collected_later' => round((float) (clone $collections)->where('source', PaymentSource::Collection)->sum('amount'), 2),
            // An estimate, so whole rupees.
            'estimated_profit' => round($profit),
            'types' => $types,
            'daily' => $this->daily($from, $to),
            'now' => $this->standing(),
        ];
    }

    /**
     * Where things stand right now, whatever period is being viewed.
     *
     * @return array{outstanding: float, customers_owing: int, vendor_payable: float, stock_value: float}
     */
    public function standing(): array
    {
        $customers = Customer::query()->withBalance()->get();
        $owing = $customers->filter(fn (Customer $c) => $c->balance() > 0);

        $value = 0.0;

        foreach ($this->stock->balances() as $type => $balance) {
            $value += ($balance['warehouse'] + max(0, $balance['vehicle'])) * ($this->stock->unitCost(PoultryType::from($type)) ?? 0);
        }

        return [
            'outstanding' => round($owing->sum(fn (Customer $c) => $c->balance()), 2),
            'customers_owing' => $owing->count(),
            'vendor_payable' => round(Vendor::query()->withBalance()->get()->sum(fn (Vendor $v) => max(0, $v->balance())), 2),
            'stock_value' => round($value, 2),
        ];
    }

    /**
     * Sales, purchases and collections per day (for the chart). At most 62 days.
     *
     * @return list<array{date: string, sales: float, purchases: float, collections: float}>
     */
    private function daily(string $from, string $to): array
    {
        $sales = $this->sumByDay(Order::query()->whereIn('status', OrderStatus::delivered()), 'delivery_date', 'delivery_date as day, SUM(total_amount) as total', $from, $to);
        $purchases = $this->sumByDay(Purchase::query(), 'purchase_date', 'purchase_date as day, SUM(amount) as total', $from, $to);
        $collections = $this->sumByDay(Payment::query(), 'paid_on', 'paid_on as day, SUM(amount) as total', $from, $to);

        $days = [];
        $day = Carbon::parse($from);
        $end = Carbon::parse($to);

        for ($i = 0; $i < 62 && $day->lte($end); $i++) {
            $key = $day->toDateString();
            $days[] = [
                'date' => $key,
                'sales' => round((float) ($sales[$key] ?? 0), 2),
                'purchases' => round((float) ($purchases[$key] ?? 0), 2),
                'collections' => round((float) ($collections[$key] ?? 0), 2),
            ];
            $day = $day->addDay();
        }

        return $days;
    }

    /**
     * @param  Builder<covariant \Illuminate\Database\Eloquent\Model>  $query
     * @param  literal-string  $select  "<date column> as day, SUM(<amount column>) as total"
     * @return Collection<array-key, mixed>
     */
    private function sumByDay($query, string $dateColumn, string $select, string $from, string $to): Collection
    {
        return $query
            ->selectRaw($select)
            ->whereBetween($dateColumn, [$from, $to])
            ->groupBy($dateColumn)
            ->toBase()
            ->get()
            ->mapWithKeys(fn ($row) => [substr((string) $row->day, 0, 10) => $row->total]);
    }
}
