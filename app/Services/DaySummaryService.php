<?php

namespace App\Services;

use App\Enums\ClearanceStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentSource;
use App\Enums\PoultryType;
use App\Enums\SettlementKind;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\VendorPayment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * The day-by-day summary: the driver settlement (what went out and was
 * delivered) and the account settlement (what money came in, from the drivers
 * and from the accountant) side by side, with purchases, expenses and profit.
 *
 * It only reads: settling stays on the two settlement pages. The figures are
 * always live, so a day that is settled may differ from its saved copy if
 * something was changed afterwards.
 */
class DaySummaryService
{
    public function __construct(
        private readonly SettlementService $settlements,
        private readonly PreviousAmountService $previous,
    ) {}

    /**
     * One day in full, and every day of its month in a table.
     *
     * @return array<string, mixed>
     */
    public function day(string $date): array
    {
        $drivers = $this->settlements->driverReport($date);
        $accounts = $this->settlements->accountReport($date);

        $monthStart = Carbon::parse($date)->startOfMonth()->toDateString();
        $monthEnd = min(Carbon::parse($date)->endOfMonth()->toDateString(), today()->toDateString());
        $days = $this->days($monthStart, max($monthEnd, $date));
        $summary = collect($days['rows'])->firstWhere('date', $date) ?? $this->days($date, $date)['rows'][0];

        return [
            'day' => $summary,
            // What we already had + the profit of the day = what we have now.
            'balance' => $this->withNext($summary),
            'types' => $this->types($date),
            // The driver settlement: what each driver picked up and delivered.
            'delivered' => [
                'drivers' => array_map(fn (array $d) => [
                    'driver' => $d['driver'],
                    'vehicle' => $d['vehicle'],
                    'shift' => $d['shift'],
                    'deliveries' => $d['deliveries'],
                    'totals' => $d['totals'],
                ], $drivers['drivers']),
                'totals' => $drivers['totals'],
            ],
            // The account settlement: every payment received on the day, and from whom.
            'received' => $this->received($date),
            'driver_cash' => $accounts['drivers'],
            'vendors' => $accounts['vendors'],
            'customers' => $accounts['customers'],
            'expenses' => $accounts['expenses'],
            'salaries' => $accounts['salaries'],
            'cash' => $accounts['cash'],
            'settlements' => [
                'driver' => $this->settled(SettlementKind::Driver, $date),
                'account' => $this->settled(SettlementKind::Account, $date),
            ],
            'month' => $days,
        ];
    }

    /**
     * The running amount of one day: previous amount + net profit = total, and
     * what the next day starts with when a person set it.
     *
     * @return array{date: string, previous: float, profit: float, total: float, set: array<string, mixed>|null, next: array<string, mixed>|null}
     */
    public function balance(string $date): array
    {
        return $this->withNext($this->days($date, $date)['rows'][0]);
    }

    /**
     * @param  array<string, mixed>  $row  a row of days()
     * @return array{date: string, previous: float, profit: float, total: float, set: array<string, mixed>|null, next: array<string, mixed>|null}
     */
    private function withNext(array $row): array
    {
        return [
            'date' => $row['date'],
            'previous' => $row['previous'],
            'profit' => $row['net_profit'],
            'total' => $row['total'],
            'set' => $row['previous_set'],
            'next' => $this->previous->setFor(Carbon::parse($row['date'])->addDay()->toDateString()),
        ];
    }

    /**
     * Every payment received on the day, one line per receipt, with what it
     * paid for: that day's deliveries, earlier ones, the old balance or an advance.
     *
     * @return array{rows: list<array<string, mixed>>, totals: array<string, float|int>}
     */
    private function received(string $date): array
    {
        $payments = Payment::query()
            ->with('customer:id,name,area', 'order:id,delivery_date', 'order.trip.driver:id,name', 'collector:id,name')
            ->where('paid_on', $date)
            ->orderBy('id')
            ->get();

        $rows = $payments
            ->groupBy('receipt')
            ->map(function (Collection $parts, string $receipt) use ($date): array {
                /** @var Payment $first */
                $first = $parts->first();
                $driver = $first->source === PaymentSource::Delivery ? $first->order?->trip?->driver?->name : null;

                $for = $parts->map(fn (Payment $p) => [
                    'order_id' => $p->order_id,
                    'number' => $p->order?->number(),
                    'delivery_date' => $p->order?->delivery_date,
                    'kind' => match (true) {
                        $p->order === null => (float) $p->balance_before > 0 ? 'opening' : 'advance',
                        substr((string) $p->order->delivery_date, 0, 10) === $date => 'same_day',
                        // Paid before the delivery it ended up on: it was an advance on the day.
                        substr((string) $p->order->delivery_date, 0, 10) > $date => 'advance',
                        default => 'earlier',
                    },
                    'amount' => (float) $p->amount,
                ])->values();

                return [
                    'receipt' => $receipt,
                    'customer' => ['id' => $first->customer->id, 'name' => $first->customer->name, 'area' => $first->customer->area],
                    'amount' => round((float) $parts->sum('amount'), 2),
                    'method' => $first->method->value,
                    'method_label' => $first->method->label(),
                    'source' => $first->source->value,
                    // Who took the money: the driver at the door, or the accountant later.
                    'taken_by' => $first->source === PaymentSource::Delivery ? $driver : $first->collector?->name,
                    'waiting' => $first->status === ClearanceStatus::Pending,
                    'for' => $for->all(),
                ];
            })
            ->values();

        $parts = $rows->flatMap(fn (array $r) => array_map(fn (array $f) => [...$f, 'source' => $r['source']], $r['for']));
        $sum = fn (Collection $c) => round((float) $c->sum('amount'), 2);
        $byDriver = $rows->where('source', PaymentSource::Delivery->value);
        $byOffice = $rows->where('source', PaymentSource::Collection->value);

        return [
            'rows' => $rows->all(),
            'totals' => [
                'receipts' => $rows->count(),
                'amount' => $sum($rows),
                'at_delivery' => $sum($byDriver),
                'by_accountant' => $sum($byOffice),
                // What the money paid for.
                'for_same_day' => $sum($parts->where('kind', 'same_day')),
                'for_earlier' => $sum($parts->whereIn('kind', ['earlier', 'opening'])),
                'advance' => $sum($parts->where('kind', 'advance')),
                'cash' => $sum($rows->where('method', 'cash')),
                'other' => $sum($rows->where('method', '!=', 'cash')),
                'waiting' => $sum($rows->where('waiting', true)),
            ],
        ];
    }

    /**
     * Each day from $from to $to: deliveries, sales, money in (driver and
     * accountant), purchases, vendor payments, expenses, profit, the running
     * amount (previous + profit = total) and whether the two settlements are closed.
     *
     * "balance" is the running amount over all the days together. "adjusted" is
     * what people changed by hand between two days.
     *
     * @return array{from: string, to: string, rows: list<array<string, mixed>>, totals: array<string, float|int>, balance: array{previous: float, profit: float, adjusted: float, total: float}}
     */
    public function days(string $from, string $to): array
    {
        $delivered = Order::query()
            ->selectRaw('delivery_date as day, COUNT(*) as orders, COUNT(DISTINCT customer_id) as customers, SUM(total_amount) as sales, SUM(paid_amount) as paid')
            ->whereBetween('delivery_date', [$from, $to])
            ->whereIn('status', OrderStatus::delivered())
            ->groupBy('delivery_date')
            ->toBase()->get()
            ->keyBy(fn ($r) => substr((string) $r->day, 0, 10));

        $received = Payment::query()
            ->selectRaw('paid_on as day, source, SUM(amount) as total')
            ->whereBetween('paid_on', [$from, $to])
            ->groupBy('paid_on', 'source')
            ->toBase()->get()
            ->groupBy(fn ($r) => substr((string) $r->day, 0, 10));

        $expenses = Expense::query()
            ->selectRaw('expense_date as day, CASE WHEN driver_id IS NULL THEN 0 ELSE 1 END as salary, SUM(amount) as total')
            ->whereBetween('expense_date', [$from, $to])
            ->groupBy('expense_date', 'salary')
            ->toBase()->get()
            ->groupBy(fn ($r) => substr((string) $r->day, 0, 10));

        $purchases = $this->byDay(Purchase::query(), 'purchase_date', $from, $to);
        $vendorPaid = $this->byDay(VendorPayment::query(), 'paid_on', $from, $to);

        $settled = DaySettlement::query()
            ->whereBetween('settlement_date', [$from, $to])
            ->whereNotNull('settled_at')
            ->get(['kind', 'settlement_date'])
            ->map(fn (DaySettlement $s) => $s->kind->value.'|'.substr((string) $s->settlement_date, 0, 10))
            ->flip();

        $rows = [];

        for ($day = Carbon::parse($from); $day->lte(Carbon::parse($to)); $day->addDay()) {
            $key = $day->toDateString();
            $d = $delivered[$key] ?? null;
            $in = collect($received[$key] ?? []);
            $out = collect($expenses[$key] ?? []);

            $atDelivery = (float) $in->where('source', PaymentSource::Delivery->value)->sum('total');
            $byAccountant = (float) $in->where('source', PaymentSource::Collection->value)->sum('total');
            $expense = (float) $out->where('salary', 0)->sum('total');
            $salary = (float) $out->where('salary', 1)->sum('total');
            $sales = (float) ($d->sales ?? 0);
            $purchase = (float) ($purchases[$key] ?? 0);
            // What the vendors charged for the whole day, sold or not (lost stock is a cost too).
            $gross = $sales - $purchase;

            $rows[] = [
                'date' => $key,
                'orders' => (int) ($d->orders ?? 0),
                'customers' => (int) ($d->customers ?? 0),
                'sales' => round($sales, 2),
                // Still unpaid today from the deliveries of that day.
                'unpaid' => max(0, round($sales - (float) ($d->paid ?? 0), 2)),
                'at_delivery' => round($atDelivery, 2),
                'by_accountant' => round($byAccountant, 2),
                'received' => round($atDelivery + $byAccountant, 2),
                'purchases' => round($purchase, 2),
                'paid_vendors' => round($vendorPaid[$key] ?? 0, 2),
                'expenses' => round($expense, 2),
                'salaries' => round($salary, 2),
                'gross_profit' => round($gross, 2),
                'net_profit' => round($gross - $expense - $salary, 2),
                'driver_settled' => isset($settled['driver|'.$key]),
                'account_settled' => isset($settled['account|'.$key]),
            ];
        }

        $running = $this->previous->run(array_column($rows, 'net_profit', 'date'));

        foreach ($rows as $i => $row) {
            $day = $running['days'][$row['date']];
            $rows[$i] += ['previous' => $day['previous'], 'total' => $day['total'], 'previous_set' => $day['set']];
        }

        unset($running['days']);
        $totals = [];

        foreach (['orders', 'sales', 'unpaid', 'at_delivery', 'by_accountant', 'received', 'purchases', 'paid_vendors', 'expenses', 'salaries', 'gross_profit', 'net_profit'] as $column) {
            $totals[$column] = round(array_sum(array_column($rows, $column)), 2);
        }

        return ['from' => $from, 'to' => $to, 'rows' => $rows, 'totals' => $totals, 'balance' => $running];
    }

    /**
     * Bought, sold and gross profit per type on one day: what was sold, less
     * everything the vendors charged for that type on the day.
     *
     * @return list<array<string, mixed>>
     */
    private function types(string $date): array
    {
        [$sold, $bought] = $this->soldAndBought($date, $date);

        return array_values(array_filter(array_map(function (PoultryType $type) use ($sold, $bought, $date): ?array {
            $s = $sold[$date][$type->value] ?? ['quantity' => 0.0, 'amount' => 0.0];
            $b = $bought[$date][$type->value] ?? ['quantity' => 0.0, 'amount' => 0.0];

            if ($s['quantity'] == 0 && $b['quantity'] == 0) {
                return null;
            }

            return [
                'poultry_type' => $type->value,
                'bought_quantity' => round($b['quantity'], 2),
                'bought_amount' => round($b['amount'], 2),
                'buy_rate' => $b['quantity'] > 0 ? round($b['amount'] / $b['quantity'], 4) : null,
                'sold_quantity' => round($s['quantity'], 2),
                'sold_amount' => round($s['amount'], 2),
                'sell_rate' => $s['quantity'] > 0 ? round($s['amount'] / $s['quantity'], 4) : null,
                'profit' => round($s['amount'] - $b['amount'], 2),
            ];
        }, PoultryType::cases())));
    }

    /**
     * day => type => quantity and amount, for what was delivered and what was bought.
     *
     * @return array{0: array<string, array<string, array{quantity: float, amount: float}>>, 1: array<string, array<string, array{quantity: float, amount: float}>>}
     */
    private function soldAndBought(string $from, string $to): array
    {
        $sold = [];
        $bought = [];

        OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->selectRaw('orders.delivery_date as day, order_items.poultry_type as kind, SUM(order_items.delivered_quantity) as quantity, SUM(order_items.amount) as amount')
            ->whereBetween('orders.delivery_date', [$from, $to])
            ->whereIn('orders.status', OrderStatus::delivered())
            ->groupBy('orders.delivery_date', 'order_items.poultry_type')
            ->toBase()->get()
            ->each(function ($r) use (&$sold) {
                $sold[substr((string) $r->day, 0, 10)][(string) $r->kind] = ['quantity' => (float) $r->quantity, 'amount' => (float) $r->amount];
            });

        Purchase::query()
            ->selectRaw('purchase_date as day, poultry_type as kind, SUM(quantity) as quantity, SUM(amount) as amount')
            ->whereBetween('purchase_date', [$from, $to])
            ->groupBy('purchase_date', 'poultry_type')
            ->toBase()->get()
            ->each(function ($r) use (&$bought) {
                $bought[substr((string) $r->day, 0, 10)][(string) $r->kind] = ['quantity' => (float) $r->quantity, 'amount' => (float) $r->amount];
            });

        return [$sold, $bought];
    }

    /**
     * @param  Builder<covariant \Illuminate\Database\Eloquent\Model>  $query
     * @param  literal-string  $column
     * @return array<string, float>
     */
    private function byDay($query, string $column, string $from, string $to): array
    {
        return $query
            ->selectRaw("{$column} as day, SUM(amount) as total")
            ->whereBetween($column, [$from, $to])
            ->groupBy($column)
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [substr((string) $r->day, 0, 10) => (float) $r->total])
            ->all();
    }

    /**
     * @return array{settled: bool, settled_at: string|null, settled_by: string|null}
     */
    private function settled(SettlementKind $kind, string $date): array
    {
        $settlement = DaySettlement::for($kind, $date);

        return [
            'settled' => (bool) $settlement?->isSettled(),
            'settled_at' => $settlement?->settled_at?->toIso8601String(),
            'settled_by' => $settlement?->settler?->name,
        ];
    }
}
