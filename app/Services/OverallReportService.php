<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Enums\PurchaseKind;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Expense;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\Trip;
use App\Models\Vendor;
use App\Models\VendorPayment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The overall summary for any two dates: orders, sales, vendor purchases and
 * payments, customers, expenses, drivers, cash in and out, stock and profit.
 *
 * Everything is counted by its own date: orders by delivery date, purchases
 * by purchase date, payments by the day they were made, expenses by the
 * expense date. Expenses do not record when they were paid, so "paid" on an
 * expense is what has been paid on it so far.
 */
class OverallReportService
{
    /** Longer than this, the breakdown is by month instead of by day. */
    private const int MAX_DAYS = 62;

    public function __construct(
        private readonly ReportService $reports,
        private readonly DaySummaryService $days,
        private readonly MoneyService $money,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function report(string $from, string $to): array
    {
        // Bought / sold / lost / profit per type, and where the business stands now.
        $summary = $this->reports->summary($from, $to);

        $orders = $this->orders($from, $to);
        $purchases = $this->purchases($from, $to);
        $vendorPayments = $this->vendorPayments($from, $to);
        $collections = $this->collections($from, $to);
        [$expenses, $driverPay] = $this->expenses($from, $to);
        $drivers = $this->drivers($from, $to);

        $sales = (float) $summary['sales'];
        $grossProfit = (float) array_sum(array_column($summary['types'], 'profit'));
        $netProfit = $grossProfit - $expenses['totals']['amount'] - $driverPay['totals']['amount'];

        $cashOut = round($vendorPayments['totals']['amount'] + $expenses['totals']['paid'] + $driverPay['totals']['paid'], 2);

        return [
            'from' => $from,
            'to' => $to,
            'days' => (int) Carbon::parse($from)->diffInDays(Carbon::parse($to)) + 1,
            'orders' => $orders,
            'types' => $summary['types'],
            'purchases' => $purchases,
            'vendor_payments' => $vendorPayments,
            'vendors' => $this->vendors($from, $to),
            'collections' => $collections,
            'customers' => $this->customers($from, $to),
            'expenses' => $expenses,
            'driver_payments' => $driverPay,
            'drivers' => $drivers,
            'cash' => [
                'in' => $collections['totals']['amount'],
                'in_methods' => $collections['methods'],
                'out_vendors' => $vendorPayments['totals']['amount'],
                'out_vendor_methods' => $vendorPayments['methods'],
                'out_expenses' => $expenses['totals']['paid'],
                'out_drivers' => $driverPay['totals']['paid'],
                'out' => $cashOut,
                'net' => round($collections['totals']['amount'] - $cashOut, 2),
            ],
            'result' => [
                'sales' => round($sales, 2),
                // Not shown on the page or in the CSV.
                'cost_of_sales' => round($sales - $grossProfit, 2),
                'gross_profit' => round($grossProfit),
                'expenses' => $expenses['totals']['amount'],
                'driver_payments' => $driverPay['totals']['amount'],
                // An estimate (cost is the average buying rate), so whole rupees.
                'net_profit' => round($netProfit),
            ],
            // Previous cash + the cash of each day = total cash.
            'balance' => $this->days->days($from, $to)['balance'],
            // Where the money is: cash, Easypaisa, JazzCash, bank, and what was moved between them.
            'accounts' => $this->money->accounts($from, $to),
            'now' => $summary['now'],
            'periods' => $this->periods($from, $to),
        ];
    }

    /* ------------------------------------------------------------------ */

    /**
     * Orders by status, and what the delivered ones came to.
     *
     * @return array<string, mixed>
     */
    private function orders(string $from, string $to): array
    {
        $byStatus = Order::query()
            ->selectRaw('status, COUNT(*) as orders, SUM(total_amount) as amount, SUM(paid_amount) as paid')
            ->whereBetween('delivery_date', [$from, $to])
            ->groupBy('status')
            ->toBase()
            ->get()
            ->keyBy('status');

        $statuses = collect(OrderStatus::cases())
            ->map(fn (OrderStatus $s) => [
                'status' => $s->value,
                'label' => $s->label(),
                'orders' => (int) ($byStatus[$s->value]->orders ?? 0),
            ])
            ->filter(fn (array $row) => $row['orders'] > 0)
            ->values()
            ->all();

        $delivered = collect(OrderStatus::delivered())->map(fn (OrderStatus $s) => $byStatus[$s->value] ?? null)->filter();
        $open = collect(OrderStatus::open())->sum(fn (OrderStatus $s) => (int) ($byStatus[$s->value]->orders ?? 0));
        $amount = round((float) $delivered->sum(fn ($r) => (float) $r->amount), 2);
        $paid = round((float) $delivered->sum(fn ($r) => (float) $r->paid), 2);

        $customers = Order::query()
            ->whereBetween('delivery_date', [$from, $to])
            ->whereIn('status', OrderStatus::delivered())
            ->distinct()
            ->count('customer_id');

        return [
            'statuses' => $statuses,
            'totals' => [
                'orders' => (int) $byStatus->sum(fn ($r) => (int) $r->orders),
                'delivered' => (int) $delivered->sum(fn ($r) => (int) $r->orders),
                'open' => $open,
                'failed' => (int) ($byStatus[OrderStatus::Failed->value]->orders ?? 0),
                'cancelled' => (int) ($byStatus[OrderStatus::Cancelled->value]->orders ?? 0),
                'customers' => $customers,
                'amount' => $amount,
                'paid' => $paid,
                'owed' => max(0, round($amount - $paid, 2)),
            ],
        ];
    }

    /**
     * Purchases from vendors: daily pickups and bulk stock for the warehouse.
     *
     * @return array<string, mixed>
     */
    private function purchases(string $from, string $to): array
    {
        $rows = Purchase::query()
            ->selectRaw('kind, COUNT(*) as purchases, SUM(amount) as amount')
            ->whereBetween('purchase_date', [$from, $to])
            ->groupBy('kind')
            ->toBase()
            ->get()
            ->keyBy('kind');

        $kinds = collect(PurchaseKind::cases())->map(fn (PurchaseKind $k) => [
            'kind' => $k->value,
            'label' => $k === PurchaseKind::Daily ? 'Daily pickups' : 'Bulk stock for the warehouse',
            'purchases' => (int) ($rows[$k->value]->purchases ?? 0),
            'amount' => round((float) ($rows[$k->value]->amount ?? 0), 2),
        ])->values()->all();

        return [
            'kinds' => $kinds,
            'totals' => [
                'purchases' => (int) $rows->sum(fn ($r) => (int) $r->purchases),
                'amount' => round((float) $rows->sum(fn ($r) => (float) $r->amount), 2),
                'vendors' => Purchase::query()->whereBetween('purchase_date', [$from, $to])->distinct()->count('vendor_id'),
            ],
        ];
    }

    /**
     * @return array{methods: list<array<string, mixed>>, totals: array<string, float|int>}
     */
    private function vendorPayments(string $from, string $to): array
    {
        $rows = VendorPayment::query()
            ->selectRaw('method, COUNT(*) as payments, SUM(amount) as amount')
            ->whereBetween('paid_on', [$from, $to])
            ->groupBy('method')
            ->toBase()
            ->get();

        return [
            'methods' => $this->methods($rows),
            'totals' => [
                'payments' => (int) $rows->sum(fn ($r) => (int) $r->payments),
                'amount' => round((float) $rows->sum(fn ($r) => (float) $r->amount), 2),
            ],
        ];
    }

    /**
     * Money received from customers: at delivery and later by the cashier.
     *
     * @return array<string, mixed>
     */
    private function collections(string $from, string $to): array
    {
        $payments = fn () => Payment::query()->whereBetween('paid_on', [$from, $to]);

        $methods = $payments()
            ->selectRaw('method, COUNT(DISTINCT receipt) as payments, SUM(amount) as amount')
            ->groupBy('method')
            ->toBase()
            ->get();

        $bySource = $payments()
            ->selectRaw('source, SUM(amount) as amount')
            ->groupBy('source')
            ->toBase()
            ->pluck('amount', 'source');

        return [
            'methods' => $this->methods($methods),
            'totals' => [
                'receipts' => (int) $payments()->distinct()->count('receipt'),
                'amount' => round((float) $methods->sum(fn ($r) => (float) $r->amount), 2),
                'at_delivery' => round((float) ($bySource[PaymentSource::Delivery->value] ?? 0), 2),
                'later' => round((float) ($bySource[PaymentSource::Collection->value] ?? 0), 2),
                'customers' => (int) $payments()->distinct()->count('customer_id'),
            ],
        ];
    }

    /**
     * Expenses, split into general expenses and money paid to drivers
     * (salary, wages, advances).
     *
     * @return array{0: array<string, mixed>, 1: array<string, mixed>}
     */
    private function expenses(string $from, string $to): array
    {
        $all = Expense::query()
            ->with('driver:id,name')
            ->whereBetween('expense_date', [$from, $to])
            ->orderBy('expense_date')
            ->orderBy('id')
            ->get();

        [$drivers, $others] = $all->partition(fn (Expense $e) => $e->driver_id !== null);

        $row = fn (Expense $e): array => [
            'id' => $e->id,
            'date' => $e->expense_date,
            'name' => $e->name,
            'reason' => $e->reason,
            'driver' => $e->driver?->name,
            'amount' => (float) $e->amount,
            'paid' => (float) $e->paid_amount,
            'remaining' => $e->remaining(),
            'status' => $e->status->value,
            'status_label' => $e->status->label(),
        ];

        $totals = fn (Collection $rows): array => [
            'count' => $rows->count(),
            'amount' => round((float) $rows->sum(fn (Expense $e) => (float) $e->amount), 2),
            'paid' => round((float) $rows->sum(fn (Expense $e) => (float) $e->paid_amount), 2),
            'remaining' => round((float) $rows->sum(fn (Expense $e) => $e->remaining()), 2),
        ];

        // The same kind of expense added up: "Fuel", "Rent", ...
        $groups = $others
            ->groupBy(fn (Expense $e) => mb_strtolower(trim($e->name)))
            ->map(fn (Collection $group) => ['name' => trim($group->first()->name), ...$totals($group)])
            ->sortByDesc('amount')
            ->values()
            ->all();

        return [
            ['rows' => $others->map($row)->values()->all(), 'groups' => $groups, 'totals' => $totals($others)],
            ['rows' => $drivers->map($row)->values()->all(), 'totals' => $totals($drivers)],
        ];
    }

    /**
     * Each driver: trips, deliveries, money taken at the door, and what was paid to them.
     *
     * @return array{rows: list<array<string, mixed>>, totals: array<string, float|int>}
     */
    private function drivers(string $from, string $to): array
    {
        $trips = Trip::query()
            ->selectRaw('driver_id as k, COUNT(*) as total')
            ->whereBetween('trip_date', [$from, $to])
            ->groupBy('driver_id')
            ->toBase()
            ->pluck('total', 'k');

        $deliveries = Order::query()
            ->join('trips', 'trips.id', '=', 'orders.trip_id')
            ->selectRaw('trips.driver_id as k, COUNT(*) as orders, SUM(orders.total_amount) as amount')
            ->whereBetween('orders.delivery_date', [$from, $to])
            ->whereIn('orders.status', OrderStatus::delivered())
            ->groupBy('trips.driver_id')
            ->toBase()
            ->get()
            ->keyBy('k');

        // Money taken at the door counts for the driver of the delivery it was taken
        // on (the first row of its receipt), wherever the money was put afterwards.
        $taken = Payment::query()
            ->join('payments as taken_on', 'taken_on.id', '=', DB::raw('(select min(p.id) from payments p where p.receipt = payments.receipt)'))
            ->join('orders', 'orders.id', '=', 'taken_on.order_id')
            ->join('trips', 'trips.id', '=', 'orders.trip_id')
            ->selectRaw('trips.driver_id as k, SUM(payments.amount) as total')
            ->where('payments.source', PaymentSource::Delivery)
            ->whereBetween('payments.paid_on', [$from, $to])
            ->groupBy('trips.driver_id')
            ->toBase()
            ->pluck('total', 'k');

        $pay = Expense::query()
            ->selectRaw('driver_id as k, SUM(amount) as amount, SUM(paid_amount) as paid')
            ->whereNotNull('driver_id')
            ->whereBetween('expense_date', [$from, $to])
            ->groupBy('driver_id')
            ->toBase()
            ->get()
            ->keyBy('k');

        $rows = [];

        foreach (Driver::query()->orderBy('name')->get(['id', 'name']) as $driver) {
            $id = $driver->id;
            $row = [
                'driver_id' => $id,
                'name' => $driver->name,
                'trips' => (int) ($trips[$id] ?? 0),
                'deliveries' => (int) ($deliveries[$id]->orders ?? 0),
                'delivered_amount' => round((float) ($deliveries[$id]->amount ?? 0), 2),
                'collected' => round((float) ($taken[$id] ?? 0), 2),
                'pay' => round((float) ($pay[$id]->amount ?? 0), 2),
                'paid' => round((float) ($pay[$id]->paid ?? 0), 2),
            ];
            $row['pay_remaining'] = max(0, round($row['pay'] - $row['paid'], 2));

            if ($row['trips'] + $row['deliveries'] === 0 && $row['collected'] == 0 && $row['pay'] == 0) {
                continue;
            }

            $rows[] = $row;
        }

        $totals = [];

        foreach (['trips', 'deliveries', 'delivered_amount', 'collected', 'pay', 'paid', 'pay_remaining'] as $column) {
            $totals[$column] = round(array_sum(array_column($rows, $column)), 2);
        }

        return ['rows' => $rows, 'totals' => $totals];
    }

    /**
     * Each vendor we bought from or paid in these days.
     *
     * @return array{rows: list<array<string, mixed>>, totals: array<string, float|int>}
     */
    private function vendors(string $from, string $to): array
    {
        $bought = Purchase::query()
            ->selectRaw('vendor_id as k, COUNT(*) as purchases, SUM(amount) as amount')
            ->whereBetween('purchase_date', [$from, $to])
            ->groupBy('vendor_id')
            ->toBase()
            ->get()
            ->keyBy('k');

        $paid = $this->sumBy(VendorPayment::query()->whereBetween('paid_on', [$from, $to]), 'vendor_id');

        $ids = $bought->keys()->merge(array_keys($paid))->unique()->all();

        $rows = array_values(Vendor::query()->withBalance()->whereKey($ids)->get()
            ->map(fn (Vendor $v) => [
                'vendor_id' => $v->id,
                'name' => $v->name,
                'purchases' => (int) ($bought[$v->id]->purchases ?? 0),
                'bought' => round((float) ($bought[$v->id]->amount ?? 0), 2),
                'paid' => round($paid[$v->id] ?? 0, 2),
                'owed_now' => $v->balance(),
            ])
            ->sortByDesc('bought')
            ->all());

        return [
            'rows' => $rows,
            'totals' => [
                'purchases' => array_sum(array_column($rows, 'purchases')),
                'bought' => round(array_sum(array_column($rows, 'bought')), 2),
                'paid' => round(array_sum(array_column($rows, 'paid')), 2),
                'owed_now' => round(array_sum(array_column($rows, 'owed_now')), 2),
            ],
        ];
    }

    /**
     * Each customer we delivered to or took money from in these days.
     *
     * @return array{rows: list<array<string, mixed>>, totals: array<string, float|int>, new: int}
     */
    private function customers(string $from, string $to): array
    {
        $delivered = Order::query()
            ->selectRaw('customer_id as k, COUNT(*) as orders, SUM(total_amount) as amount')
            ->whereBetween('delivery_date', [$from, $to])
            ->whereIn('status', OrderStatus::delivered())
            ->groupBy('customer_id')
            ->toBase()
            ->get()
            ->keyBy('k');

        $received = $this->sumBy(Payment::query()->whereBetween('paid_on', [$from, $to]), 'customer_id');

        $ids = $delivered->keys()->merge(array_keys($received))->unique()->all();

        $rows = array_values(Customer::query()->withBalance()->whereKey($ids)->byRoute()->get()
            ->map(fn (Customer $c) => [
                'customer_id' => $c->id,
                'name' => $c->name,
                'area' => $c->area,
                'orders' => (int) ($delivered[$c->id]->orders ?? 0),
                'billed' => round((float) ($delivered[$c->id]->amount ?? 0), 2),
                'received' => round($received[$c->id] ?? 0, 2),
                'owed_now' => $c->balance(),
            ])
            ->all());

        return [
            'rows' => $rows,
            'totals' => [
                'orders' => array_sum(array_column($rows, 'orders')),
                'billed' => round(array_sum(array_column($rows, 'billed')), 2),
                'received' => round(array_sum(array_column($rows, 'received')), 2),
                'owed_now' => round(array_sum(array_column($rows, 'owed_now')), 2),
            ],
            'new' => Customer::query()->whereBetween('created_at', [$from.' 00:00:00', $to.' 23:59:59'])->count(),
        ];
    }

    /**
     * Sales, purchases, expenses and money in and out for each day (or each
     * month, when the dates cover more than two months).
     *
     * @return array{by: string, rows: list<array<string, mixed>>}
     */
    private function periods(string $from, string $to): array
    {
        $start = Carbon::parse($from);
        $end = Carbon::parse($to);
        $byMonth = $start->diffInDays($end) + 1 > self::MAX_DAYS;

        $series = [
            'orders' => $this->byDay(Order::query()->where('status', '!=', OrderStatus::Cancelled), 'delivery_date', 'COUNT(*)', $from, $to),
            'sales' => $this->byDay(Order::query()->whereIn('status', OrderStatus::delivered()), 'delivery_date', 'SUM(total_amount)', $from, $to),
            'purchases' => $this->byDay(Purchase::query(), 'purchase_date', 'SUM(amount)', $from, $to),
            'expenses' => $this->byDay(Expense::query(), 'expense_date', 'SUM(amount)', $from, $to),
            'received' => $this->byDay(Payment::query(), 'paid_on', 'SUM(amount)', $from, $to),
            'paid_vendors' => $this->byDay(VendorPayment::query(), 'paid_on', 'SUM(amount)', $from, $to),
        ];

        $rows = [];

        for ($day = $start->copy(); $day->lte($end); $day->addDay()) {
            $date = $day->toDateString();
            $key = $byMonth ? substr($date, 0, 7) : $date;
            $rows[$key] ??= ['period' => $key, 'orders' => 0, 'sales' => 0.0, 'purchases' => 0.0, 'expenses' => 0.0, 'received' => 0.0, 'paid_vendors' => 0.0];

            foreach ($series as $name => $values) {
                $rows[$key][$name] += $values[$date] ?? 0;
            }
        }

        return [
            'by' => $byMonth ? 'month' : 'day',
            'rows' => array_values(array_map(function (array $row): array {
                foreach (['sales', 'purchases', 'expenses', 'received', 'paid_vendors'] as $name) {
                    $row[$name] = round($row[$name], 2);
                }
                $row['orders'] = (int) $row['orders'];

                return $row;
            }, $rows)),
        ];
    }

    /* ------------------------------------------------------------------ */

    /**
     * @param  Collection<int, \stdClass>  $rows  method, payments, amount
     * @return list<array{method: string, label: string, payments: int, amount: float}>
     */
    private function methods(Collection $rows): array
    {
        $byMethod = $rows->keyBy('method');

        return array_values(collect(PaymentMethod::cases())
            ->map(fn (PaymentMethod $m) => [
                'method' => $m->value,
                'label' => $m->label(),
                'payments' => (int) ($byMethod[$m->value]->payments ?? 0),
                'amount' => round((float) ($byMethod[$m->value]->amount ?? 0), 2),
            ])
            ->filter(fn (array $row) => $row['payments'] > 0)
            ->all());
    }

    /**
     * @param  Builder<covariant \Illuminate\Database\Eloquent\Model>  $query
     * @param  literal-string  $key
     * @return array<int, float>
     */
    private function sumBy($query, string $key): array
    {
        return $query
            ->selectRaw("{$key} as k, SUM(amount) as total")
            ->groupBy($key)
            ->toBase()
            ->pluck('total', 'k')
            ->map(fn ($v) => (float) $v)
            ->all();
    }

    /**
     * @param  Builder<covariant \Illuminate\Database\Eloquent\Model>  $query
     * @param  literal-string  $dateColumn
     * @param  literal-string  $aggregate  e.g. "SUM(amount)"
     * @return array<string, float>
     */
    private function byDay($query, string $dateColumn, string $aggregate, string $from, string $to): array
    {
        return $query
            ->selectRaw("{$dateColumn} as day, {$aggregate} as total")
            ->whereBetween($dateColumn, [$from, $to])
            ->groupBy($dateColumn)
            ->toBase()
            ->get()
            ->mapWithKeys(fn ($row) => [substr((string) $row->day, 0, 10) => (float) $row->total])
            ->all();
    }
}
