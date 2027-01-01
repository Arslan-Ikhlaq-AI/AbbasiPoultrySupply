<?php

namespace App\Services;

use App\Enums\MoneyAccount;
use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Enums\PickupStatus;
use App\Enums\SettlementKind;
use App\Enums\StockMovementType;
use App\Exceptions\BusinessRuleException;
use App\Models\Customer;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\MoneyTransfer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The two end-of-day settlement reports, and closing a day off.
 *
 *   Driver settlement   per driver: what they picked up from vendors, what they
 *                       delivered to each customer, the money they took, what
 *                       customers still owe, and the cash they handed in.
 *   Account settlement  for the whole business: vendors (bought, paid, still
 *                       owed), customers (billed, received, still owing), money
 *                       the drivers took, expenses and driver salaries.
 *
 * Settling keeps a copy of the report as it was, so a settled day always reads
 * the same. If anything for that day is changed afterwards, the page says so;
 * unsettle, check, and settle again.
 */
class SettlementService
{
    public function __construct(private readonly OrderCoverService $covers) {}

    /* ------------------------------------------------------------------ */
    /* Driver settlement */
    /* ------------------------------------------------------------------ */

    /**
     * Every driver who worked on the day, worked out from the live data, and
     * the same work put together per trip (one vehicle with all its drivers).
     *
     * @return array{date: string, drivers: array<int, array<string, mixed>>, trips: list<array<string, mixed>>, totals: array<string, float>}
     */
    public function driverReport(string $date): array
    {
        $drivers = $this->driverRows(Trip::query()->where('trip_date', $date));

        return [
            'date' => $date,
            'drivers' => $drivers,
            'trips' => $this->tripsFrom($drivers, $date),
            'totals' => $this->driverTotals($drivers),
        ];
    }

    /**
     * Every trip between two days (both included), newest day first, for the
     * trips page.
     *
     * @return array{trips: list<array<string, mixed>>, totals: array<string, float>}
     */
    public function tripsBetween(string $from, string $to): array
    {
        $drivers = $this->driverRows(Trip::query()->whereBetween('trip_date', [$from, $to]));
        $trips = $this->tripsFrom($drivers);

        usort($trips, fn (array $a, array $b) => [$b['date'], $a['number']] <=> [$a['date'], $b['number']]);

        return ['trips' => $trips, 'totals' => $this->driverTotals($drivers)];
    }

    /**
     * One row per driver (per Trip model) with their pickups, deliveries,
     * money and stock.
     *
     * @param  Builder<Trip>  $query
     * @return array<int, array<string, mixed>>
     */
    private function driverRows(Builder $query): array
    {
        $trips = $query
            ->with([
                'driver:id,name,phone',
                'vehicle:id,name,plate_number',
                'pickups' => fn ($q) => $q->where('status', '!=', PickupStatus::Cancelled)->with('vendor:id,name', 'purchase')->orderBy('id'),
                'orders' => fn ($q) => $q->where('status', '!=', OrderStatus::Cancelled)->with('customer:id,name,area', 'items')->orderBy('stop_number')->orderBy('id'),
            ])
            ->orderBy('trip_date')
            ->orderBy('vehicle_id')
            ->orderBy('shift')
            ->get();

        $received = $this->receivedAtDelivery($trips->flatMap(fn (Trip $trip) => $trip->orders->modelKeys())->all());
        $stock = $this->tripStock($trips->modelKeys());
        $this->covers->describe($trips->flatMap(fn (Trip $trip) => $trip->orders));

        return $trips->map(fn (Trip $trip): array => $this->driverRow($trip, $received, $stock[$trip->id] ?? []))->values()->all();
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows  driver rows or trip rows
     * @return array<string, float>
     */
    private function driverTotals(array $rows): array
    {
        $keys = ['pickups', 'pickups_done', 'vendor_amount', 'deliveries', 'deliveries_done', 'sales', 'received', 'received_cash', 'received_other', 'outstanding'];
        $totals = [];

        foreach ($keys as $key) {
            $totals[$key] = round(array_sum(array_map(fn (array $d) => $d['totals'][$key], $rows)), 2);
        }

        return $totals;
    }

    /**
     * Put the drivers' rows together per trip: one vehicle on one day, with
     * every driver who took it out. What was put on the vehicle, what each
     * customer got and what is left are counted for the whole trip, so a
     * vehicle handed from one driver to the next reads as one.
     *
     * Works on live rows and on the rows saved when a day was settled.
     *
     * @param  array<int, array<string, mixed>>  $drivers
     * @param  string|null  $date  for rows saved before they carried their date
     * @return list<array<string, mixed>>
     */
    public function tripsFrom(array $drivers, ?string $date = null): array
    {
        $groups = [];

        foreach ($drivers as $row) {
            $day = (string) ($row['date'] ?? $date);
            $groups[$day.'|'.$row['vehicle']['plate_number']][] = $row;
        }

        $trips = [];

        foreach ($groups as $key => $rows) {
            usort($rows, fn (array $a, array $b) => [$a['shift'], $a['trip_id']] <=> [$b['shift'], $b['trip_id']]);
            [$day] = explode('|', $key, 2);

            $tag = fn (array $row, string $list) => array_map(
                fn (array $item) => [...$item, 'driver' => $row['driver']['name']],
                $row[$list],
            );

            $statuses = array_unique(array_column($rows, 'status'));

            $trips[] = [
                'key' => $key,
                'date' => $day,
                // The first driver record on the vehicle: keeps the trip number steady.
                'first_id' => array_reduce($rows, fn (int $lowest, array $row) => min($lowest, (int) $row['trip_id']), PHP_INT_MAX),
                'vehicle' => $rows[0]['vehicle'],
                'status' => count($statuses) === 1 ? $statuses[0] : 'dispatched',
                'drivers' => array_map(fn (array $row) => [
                    'trip_id' => $row['trip_id'],
                    'id' => $row['driver']['id'],
                    'name' => $row['driver']['name'],
                    'phone' => $row['driver']['phone'],
                    'shift' => $row['shift'],
                    'status' => $row['status'],
                    'deliveries' => $row['totals']['deliveries'],
                    'deliveries_done' => $row['totals']['deliveries_done'],
                    'received' => $row['totals']['received'],
                    'received_cash' => $row['totals']['received_cash'],
                ], $rows),
                'pickups' => array_merge(...array_map(fn (array $row) => $tag($row, 'pickups'), $rows)),
                'deliveries' => array_merge(...array_map(fn (array $row) => $tag($row, 'deliveries'), $rows)),
                'stock' => $this->tripStockRows($rows),
                'totals' => $this->driverTotals($rows),
            ];
        }

        // Number the trips of each day in the order they were made.
        usort($trips, fn (array $a, array $b) => [$a['date'], $a['first_id']] <=> [$b['date'], $b['first_id']]);
        $counts = [];

        foreach ($trips as $i => $trip) {
            $counts[$trip['date']] = ($counts[$trip['date']] ?? 0) + 1;
            $trips[$i]['number'] = $counts[$trip['date']];
            unset($trips[$i]['first_id']);
        }

        return $trips;
    }

    /**
     * The birds on one vehicle for the whole trip. Hand-overs between its
     * drivers cancel out.
     *
     * @param  array<int, array<string, mixed>>  $rows
     * @return list<array<string, mixed>>
     */
    private function tripStockRows(array $rows): array
    {
        $types = [];

        foreach ($rows as $row) {
            foreach ($row['stock'] as $line) {
                $type = $line['poultry_type'];
                $types[$type] ??= ['poultry_type' => $type, 'collected' => 0.0, 'loaded' => 0.0, 'total' => 0.0, 'delivered' => 0.0, 'returned' => 0.0, 'lost' => 0.0, 'moved' => 0.0, 'left' => 0.0];

                foreach (['collected', 'loaded', 'delivered', 'returned', 'lost'] as $key) {
                    $types[$type][$key] += (float) $line[$key];
                }

                // Hand-overs on the same vehicle cancel out; what stays was taken from (+) or given to (-) another vehicle.
                $types[$type]['moved'] += (float) $line['handover'];
            }
        }

        return array_values(array_map(function (array $line): array {
            foreach (['collected', 'loaded', 'delivered', 'returned', 'lost'] as $key) {
                $line[$key] = round($line[$key], 2);
            }

            // Everything put on the vehicle, and what is still on it after the trip.
            $line['moved'] = round($line['moved'], 2);
            $line['total'] = round($line['collected'] + $line['loaded'] + $line['moved'], 2);
            $line['left'] = round($line['total'] - $line['delivered'] - $line['returned'] - $line['lost'], 2);

            return $line;
        }, $types));
    }

    /**
     * @param  array<int, array{total: float, cash: float}>  $received  order id => money taken at delivery
     * @param  array<string, array<string, float>>  $stock  type => movement => vehicle change
     * @return array<string, mixed>
     */
    private function driverRow(Trip $trip, array $received, array $stock): array
    {
        $pickups = $trip->pickups->map(function (PurchasePlanItem $item): array {
            $collected = $item->status === PickupStatus::Collected;
            $quantity = $collected ? (float) $item->collected_quantity : (float) $item->quantity;
            $amount = $collected
                ? (float) ($item->purchase->amount ?? round($quantity * (float) $item->rate, 2))
                : 0.0;

            return [
                'id' => $item->id,
                'vendor' => $item->vendor->name,
                'poultry_type' => $item->poultry_type->value,
                'planned_quantity' => (float) $item->quantity,
                'quantity' => $collected ? $quantity : null,
                'rate' => $item->purchase ? (float) $item->purchase->rate : ($item->rate === null ? null : (float) $item->rate),
                'amount' => round($amount, 2),
                'collected' => $collected,
                'on_guarantee' => $item->on_guarantee,
                // Collected on guarantee, not finished yet: the amount is still 0.
                'guarantee_open' => $item->isGuaranteeOpen(),
            ];
        })->values()->all();

        $deliveries = $trip->orders->map(function (Order $order) use ($received): array {
            $done = $order->status->isDelivered();
            $got = $received[$order->id] ?? ['total' => 0.0, 'cash' => 0.0];
            $total = (float) $order->total_amount;

            return [
                'order_id' => $order->id,
                'number' => $order->number(),
                'customer' => $order->customer->name,
                'area' => $order->customer->area,
                'status' => $order->status->value,
                'items' => $order->items->map(fn (OrderItem $item) => [
                    'poultry_type' => $item->poultry_type->value,
                    // Before delivery, what was ordered.
                    'quantity' => (float) ($done ? $item->delivered_quantity : $item->quantity),
                    'rate' => $item->rate === null ? null : (float) $item->rate,
                    'amount' => (float) $item->amount,
                ])->values()->all(),
                // Part of a split order, and what one driver gave for another (see OrderCoverService).
                'split' => $order->split,
                'total' => $total,
                'received' => round($got['total'], 2),
                'received_cash' => round($got['cash'], 2),
                // What the customer did not pay the driver for this delivery.
                'outstanding' => $done ? max(0, round($total - $got['total'], 2)) : 0.0,
            ];
        })->values()->all();

        $stockRows = collect($stock)->map(function (array $moves, string $type): array {
            $get = fn (StockMovementType $t) => round((float) ($moves[$t->value] ?? 0), 2);

            return [
                'poultry_type' => $type,
                'collected' => $get(StockMovementType::Collected),
                'loaded' => $get(StockMovementType::Loaded),
                'delivered' => 0.0 - $get(StockMovementType::Delivered),
                // To the warehouse, or back to the vendor (taken on guarantee).
                'returned' => 0.0 - $get(StockMovementType::Returned) - $get(StockMovementType::VendorReturn),
                'lost' => 0.0 - $get(StockMovementType::Loss),
                // + taken over from the previous driver, - handed to the next one.
                'handover' => $get(StockMovementType::Handover),
                'left' => round(array_sum($moves), 2),
            ];
        })->values()->all();

        $sum = fn (array $rows, string $key) => round(array_sum(array_column($rows, $key)), 2);
        $receivedTotal = $sum($deliveries, 'received');
        $receivedCash = $sum($deliveries, 'received_cash');

        return [
            'trip_id' => $trip->id,
            'date' => $trip->trip_date,
            'driver' => ['id' => $trip->driver->id, 'name' => $trip->driver->name, 'phone' => $trip->driver->phoneDisplay()],
            'vehicle' => ['id' => $trip->vehicle->id, 'name' => $trip->vehicle->name, 'plate_number' => $trip->vehicle->plate_number],
            'shift' => $trip->shift,
            'status' => $trip->status->value,
            'pickups' => $pickups,
            'deliveries' => $deliveries,
            'stock' => $stockRows,
            'totals' => [
                'pickups' => count($pickups),
                'pickups_done' => count(array_filter($pickups, fn ($p) => $p['collected'])),
                'vendor_amount' => $sum($pickups, 'amount'),
                'deliveries' => count($deliveries),
                'deliveries_done' => count(array_filter($deliveries, fn ($d) => in_array($d['status'], ['delivered', 'partially_delivered'], true))),
                'sales' => $sum($deliveries, 'total'),
                'received' => $receivedTotal,
                // Only cash is in the driver's pocket; bank and mobile transfers went straight to us.
                'received_cash' => $receivedCash,
                'received_other' => round($receivedTotal - $receivedCash, 2),
                'outstanding' => $sum($deliveries, 'outstanding'),
            ],
        ];
    }

    /**
     * Money taken by the driver when each order was handed over.
     *
     * One collection at the door can spill over onto older deliveries or the
     * opening balance (each part is its own payment row, all sharing a
     * receipt), so the whole receipt counts for the order it was taken on.
     *
     * @param  array<int, mixed>  $orderIds
     * @return array<int, array{total: float, cash: float}>
     */
    private function receivedAtDelivery(array $orderIds): array
    {
        if ($orderIds === []) {
            return [];
        }

        $touching = Payment::query()
            ->where('source', PaymentSource::Delivery)
            ->whereIn('order_id', $orderIds)
            ->distinct()
            ->pluck('receipt');

        // receipt => the order it was taken on (the first row of a receipt is that order).
        // A receipt taken on another delivery that only spilled onto one of these is left out.
        $receipts = Payment::query()
            ->whereIn('receipt', $touching)
            ->orderBy('id')
            ->get(['receipt', 'order_id'])
            ->unique('receipt')
            ->filter(fn (Payment $first) => in_array($first->order_id, $orderIds))
            ->pluck('order_id', 'receipt');

        $result = [];

        Payment::query()
            ->whereIn('receipt', $receipts->keys())
            ->get(['receipt', 'amount', 'method'])
            ->each(function (Payment $payment) use ($receipts, &$result) {
                $orderId = (int) $receipts[$payment->receipt];
                $result[$orderId] ??= ['total' => 0.0, 'cash' => 0.0];
                $result[$orderId]['total'] += (float) $payment->amount;

                if ($payment->method === PaymentMethod::Cash) {
                    $result[$orderId]['cash'] += (float) $payment->amount;
                }
            });

        return $result;
    }

    /**
     * How the stock on each vehicle moved: trip => type => movement => change.
     *
     * @param  array<int, mixed>  $tripIds
     * @return array<int, array<string, array<string, float>>>
     */
    private function tripStock(array $tripIds): array
    {
        $result = [];

        StockMovement::query()
            ->selectRaw('trip_id, poultry_type as kind, type as movement, SUM(vehicle_change) as quantity')
            ->whereIn('trip_id', $tripIds)
            ->groupBy('trip_id', 'poultry_type', 'type')
            ->toBase()
            ->get()
            ->each(function ($row) use (&$result) {
                $result[(int) $row->trip_id][(string) $row->kind][(string) $row->movement] = (float) $row->quantity;
            });

        return $result;
    }

    /* ------------------------------------------------------------------ */
    /* Account settlement */
    /* ------------------------------------------------------------------ */

    /**
     * Everything that came in and went out of the business on the day.
     *
     * @return array<string, mixed>
     */
    public function accountReport(string $date): array
    {
        $vendors = $this->vendorRows($date);
        $customers = $this->customerRows($date);
        $drivers = $this->driverCash($date);

        $expenses = Expense::query()->with('driver:id,name')->where('expense_date', $date)->orderBy('id')->get();
        [$salaries, $others] = $expenses->partition(fn (Expense $e) => $e->driver_id !== null);

        $expenseRow = fn (Expense $e): array => [
            'id' => $e->id,
            'name' => $e->name,
            'reason' => $e->reason,
            'driver' => $e->driver?->name,
            'amount' => (float) $e->amount,
            'paid' => (float) $e->paid_amount,
            'remaining' => $e->remaining(),
            'status' => $e->status->value,
        ];
        $expenseTotals = fn (Collection $rows): array => [
            'amount' => round((float) $rows->sum(fn (Expense $e) => (float) $e->amount), 2),
            'paid' => round((float) $rows->sum(fn (Expense $e) => (float) $e->paid_amount), 2),
            'remaining' => round((float) $rows->sum(fn (Expense $e) => $e->remaining()), 2),
        ];

        $vendorPaid = VendorPayment::query()->where('paid_on', $date)->get(['amount', 'method']);
        $customerPaid = Payment::query()->where('paid_on', $date)->get(['amount', 'method', 'source']);
        $isCash = fn ($p) => $p->method === PaymentMethod::Cash;

        $in = [
            'cash' => round((float) $customerPaid->filter($isCash)->sum('amount'), 2),
            'other' => round((float) $customerPaid->reject($isCash)->sum('amount'), 2),
        ];
        $out = [
            'vendors_cash' => round((float) $vendorPaid->filter($isCash)->sum('amount'), 2),
            'vendors_other' => round((float) $vendorPaid->reject($isCash)->sum('amount'), 2),
            'expenses' => $expenseTotals($others)['paid'],
            'salaries' => $expenseTotals($salaries)['paid'],
        ];

        // What left the cash box for expenses, and what was put in the bank (or came back from it).
        $expensesInCash = round((float) $expenses->filter($isCash)->sum(fn (Expense $e) => (float) $e->paid_amount), 2);
        $moves = MoneyTransfer::query()->where('moved_on', $date)->whereNotNull('from_account')->whereNotNull('to_account')->get();
        $cashMovedOut = round((float) $moves->where('from_account', MoneyAccount::Cash)->sum('amount'), 2);
        $cashMovedIn = round((float) $moves->where('to_account', MoneyAccount::Cash)->sum('amount'), 2);

        $sales = $customers['totals']['billed'];
        $purchases = $vendors['totals']['bought'];
        $costs = $expenseTotals($expenses)['amount'];

        return [
            'date' => $date,
            'vendors' => $vendors,
            'customers' => $customers,
            'drivers' => $drivers,
            'expenses' => ['rows' => $others->map($expenseRow)->values()->all(), 'totals' => $expenseTotals($others)],
            'salaries' => ['rows' => $salaries->map($expenseRow)->values()->all(), 'totals' => $expenseTotals($salaries)],
            'cash' => [
                'in' => $in,
                'out' => $out,
                'in_total' => round($in['cash'] + $in['other'], 2),
                'out_total' => round(array_sum($out), 2),
                // Cash that came in less cash that went out: what the cash box should have gained.
                'net_cash' => round($in['cash'] - $out['vendors_cash'] - $expensesInCash - $cashMovedOut + $cashMovedIn, 2),
                // Expenses and salaries not paid in cash, so the sum above can be followed.
                'expenses_other' => round($out['expenses'] + $out['salaries'] - $expensesInCash, 2),
                // Cash put in the bank, and cash taken out of it.
                'moved_out' => $cashMovedOut,
                'moved_in' => $cashMovedIn,
                // Including bank and mobile transfers.
                'net_all' => round($in['cash'] + $in['other'] - array_sum($out), 2),
            ],
            'result' => [
                'sales' => $sales,
                'purchases' => $purchases,
                'expenses' => $costs,
                // Rough: purchases can be warehouse stock sold on another day.
                'margin' => round($sales - $purchases - $costs, 2),
            ],
        ];
    }

    /**
     * Each vendor we bought from or paid on the day: what we owed before,
     * what was added, what was paid, what we still owe at the end of the day.
     *
     * @return array{rows: list<array<string, mixed>>, totals: array<string, float>, owed_all: float}
     */
    private function vendorRows(string $date): array
    {
        $boughtBefore = $this->sumBy(Purchase::query()->where('purchase_date', '<', $date), 'vendor_id', 'vendor_id as k, SUM(amount) as total');
        $paidBefore = $this->sumBy(VendorPayment::query()->where('paid_on', '<', $date), 'vendor_id', 'vendor_id as k, SUM(amount) as total');
        $boughtToday = $this->sumBy(Purchase::query()->where('purchase_date', $date), 'vendor_id', 'vendor_id as k, SUM(amount) as total');
        $paidToday = $this->sumBy(VendorPayment::query()->where('paid_on', $date), 'vendor_id', 'vendor_id as k, SUM(amount) as total');
        $quantities = Purchase::query()
            ->selectRaw('vendor_id, poultry_type as kind, SUM(quantity) as quantity')
            ->where('purchase_date', $date)
            ->groupBy('vendor_id', 'poultry_type')
            ->toBase()
            ->get()
            ->groupBy('vendor_id');

        $owedAll = 0.0;
        $rows = [];

        foreach (Vendor::query()->orderBy('name')->get(['id', 'name', 'opening_balance']) as $vendor) {
            $opening = round((float) $vendor->opening_balance + ($boughtBefore[$vendor->id] ?? 0) - ($paidBefore[$vendor->id] ?? 0), 2);
            $bought = round($boughtToday[$vendor->id] ?? 0, 2);
            $paid = round($paidToday[$vendor->id] ?? 0, 2);
            $closing = round($opening + $bought - $paid, 2);
            $owedAll += max(0, $closing);

            if ($bought == 0 && $paid == 0) {
                continue;
            }

            $rows[] = [
                'vendor_id' => $vendor->id,
                'name' => $vendor->name,
                'quantities' => collect($quantities[$vendor->id] ?? [])->map(fn ($q) => [
                    'poultry_type' => (string) $q->kind,
                    'quantity' => round((float) $q->quantity, 2),
                ])->values()->all(),
                'opening' => $opening,
                'bought' => $bought,
                'paid' => $paid,
                'closing' => $closing,
            ];
        }

        return [
            'rows' => $rows,
            'totals' => $this->columnTotals($rows, ['opening', 'bought', 'paid', 'closing']),
            'owed_all' => round($owedAll, 2),
        ];
    }

    /**
     * Each customer we delivered to or took money from on the day.
     *
     * @return array{rows: list<array<string, mixed>>, totals: array<string, float>, owed_all: float}
     */
    private function customerRows(string $date): array
    {
        $delivered = fn () => Order::query()->whereIn('status', OrderStatus::delivered());

        $billedBefore = $this->sumBy($delivered()->where('delivery_date', '<', $date), 'customer_id', 'customer_id as k, SUM(total_amount) as total');
        $paidBefore = $this->sumBy(Payment::query()->where('paid_on', '<', $date), 'customer_id', 'customer_id as k, SUM(amount) as total');
        $billedToday = $this->sumBy($delivered()->where('delivery_date', $date), 'customer_id', 'customer_id as k, SUM(total_amount) as total');
        $paidToday = Payment::query()
            ->selectRaw('customer_id, source, SUM(amount) as total')
            ->where('paid_on', $date)
            ->groupBy('customer_id', 'source')
            ->toBase()
            ->get()
            ->groupBy('customer_id');

        $owedAll = 0.0;
        $rows = [];

        foreach (Customer::query()->byRoute()->get(['id', 'name', 'area', 'opening_balance']) as $customer) {
            $atDelivery = 0.0;
            $later = 0.0;

            foreach ($paidToday[$customer->id] ?? [] as $row) {
                $row->source === PaymentSource::Delivery->value
                    ? $atDelivery += (float) $row->total
                    : $later += (float) $row->total;
            }

            $opening = round((float) $customer->opening_balance + ($billedBefore[$customer->id] ?? 0) - ($paidBefore[$customer->id] ?? 0), 2);
            $billed = round($billedToday[$customer->id] ?? 0, 2);
            $received = round($atDelivery + $later, 2);
            $closing = round($opening + $billed - $received, 2);
            $owedAll += max(0, $closing);

            if ($billed == 0 && $received == 0) {
                continue;
            }

            $rows[] = [
                'customer_id' => $customer->id,
                'name' => $customer->name,
                'area' => $customer->area,
                'opening' => $opening,
                'billed' => $billed,
                'received_at_delivery' => round($atDelivery, 2),
                'received_later' => round($later, 2),
                'received' => $received,
                'closing' => $closing,
            ];
        }

        return [
            'rows' => $rows,
            'totals' => $this->columnTotals($rows, ['opening', 'billed', 'received_at_delivery', 'received_later', 'received', 'closing']),
            'owed_all' => round($owedAll, 2),
        ];
    }

    /**
     * Money the drivers took at the door on the day, and what they handed in
     * (from the driver settlement, once that day is settled).
     *
     * @return array{rows: array<int, array<string, mixed>>, totals: array<string, float>, settled: bool}
     */
    private function driverCash(string $date): array
    {
        $payments = Payment::query()
            ->with('order.trip.driver:id,name')
            ->where('source', PaymentSource::Delivery)
            ->where('paid_on', $date)
            ->get();

        $settlement = DaySettlement::for(SettlementKind::Driver, $date);
        $handovers = $settlement?->isSettled() ? ($settlement->handovers ?? []) : null;

        $rows = $payments
            ->groupBy('receipt')
            // The driver of the delivery the money was taken on.
            ->map(fn (Collection $receipt) => [
                'driver' => $receipt->first(fn (Payment $p) => $p->order?->trip !== null)?->order?->trip?->driver,
                'total' => (float) $receipt->sum('amount'),
                'cash' => (float) $receipt->filter(fn (Payment $p) => $p->method === PaymentMethod::Cash)->sum('amount'),
            ])
            ->groupBy(fn (array $r) => $r['driver']->id ?? 0)
            ->map(function (Collection $group, int $driverId) use ($handovers): array {
                $cash = round($group->sum('cash'), 2);
                $handed = $handovers === null || $driverId === 0 ? null : round((float) ($handovers[$driverId] ?? 0), 2);

                return [
                    'driver_id' => $driverId ?: null,
                    // Delivered by someone in the office, without a driver.
                    'name' => $group->first()['driver']->name ?? null,
                    'received' => round($group->sum('total'), 2),
                    'cash' => $cash,
                    'other' => round($group->sum('total') - $cash, 2),
                    'handed_over' => $handed,
                    'difference' => $handed === null ? null : round($handed - $cash, 2),
                ];
            })
            ->sortBy('name')
            ->values()
            ->all();

        return [
            'rows' => $rows,
            'totals' => $this->columnTotals($rows, ['received', 'cash', 'other']),
            'settled' => $handovers !== null,
        ];
    }

    /**
     * @param  Builder<covariant \Illuminate\Database\Eloquent\Model>  $query
     * @param  literal-string  $select  "<key column> as k, SUM(<amount column>) as total"
     * @return array<int, float>
     */
    private function sumBy($query, string $key, string $select): array
    {
        return $query
            ->selectRaw($select)
            ->groupBy($key)
            ->toBase()
            ->pluck('total', 'k')
            ->map(fn ($v) => (float) $v)
            ->all();
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     * @param  list<string>  $columns
     * @return array<string, float>
     */
    private function columnTotals(array $rows, array $columns): array
    {
        $totals = [];

        foreach ($columns as $column) {
            $totals[$column] = round(array_sum(array_column($rows, $column)), 2);
        }

        return $totals;
    }

    /* ------------------------------------------------------------------ */
    /* Settling */
    /* ------------------------------------------------------------------ */

    /**
     * The report for a kind and day, from the live data.
     *
     * @return array<string, mixed>
     */
    public function report(SettlementKind $kind, string $date): array
    {
        return $kind === SettlementKind::Driver ? $this->driverReport($date) : $this->accountReport($date);
    }

    /**
     * What the page shows: the saved copy once a day is settled (and whether
     * anything has changed since), the live figures otherwise.
     *
     * @return array{report: array<string, mixed>, settlement: array<string, mixed>|null, changed: bool}
     */
    public function view(SettlementKind $kind, string $date): array
    {
        $settlement = DaySettlement::for($kind, $date);
        $live = $this->report($kind, $date);

        if (! $settlement?->isSettled() || $settlement->snapshot === null) {
            return ['report' => $live, 'settlement' => $settlement ? $this->settlementPage($settlement) : null, 'changed' => false];
        }

        $snapshot = $settlement->snapshot;

        // Days settled before trips existed: put their drivers together per trip.
        if ($kind === SettlementKind::Driver && ! isset($snapshot['trips'])) {
            $snapshot['trips'] = $this->tripsFrom($snapshot['drivers'] ?? [], $date);
        }

        // Days settled before customers were listed by route: same figures, route order.
        if (isset($snapshot['customers']['rows'])) {
            $place = Customer::query()->byRoute()->pluck('id')->flip();
            usort($snapshot['customers']['rows'], fn (array $a, array $b) => ($place[$a['customer_id']] ?? PHP_INT_MAX) <=> ($place[$b['customer_id']] ?? PHP_INT_MAX));
        }

        return [
            'report' => $snapshot,
            'settlement' => $this->settlementPage($settlement),
            'changed' => $this->fingerprint($kind, $live) !== $this->fingerprint($kind, $settlement->snapshot),
        ];
    }

    /**
     * Close a day off with the figures as they are now.
     *
     * @param  array<int|string, float|int|string|null>  $handovers  driver id => cash handed in (driver kind)
     * @param  float|null  $carryAmount  total cash in hand at the end of the day (account kind); null = as calculated
     */
    public function settle(SettlementKind $kind, string $date, User $by, array $handovers = [], ?float $cashCounted = null, ?string $note = null, ?float $carryAmount = null): DaySettlement
    {
        if ($date > today()->toDateString()) {
            throw new BusinessRuleException(__('A day that has not happened yet cannot be settled.'));
        }

        $settlement = DB::transaction(function () use ($kind, $date, $by, $handovers, $cashCounted, $note, $carryAmount) {
            $settlement = DaySettlement::query()->lockForUpdate()->firstOrNew(['kind' => $kind, 'settlement_date' => $date]);

            if ($settlement->isSettled()) {
                throw new BusinessRuleException(__('This day is already settled. Unsettle it first to make changes.'));
            }

            $report = $this->report($kind, $date);

            if ($kind === SettlementKind::Driver) {
                if ($report['drivers'] === []) {
                    throw new BusinessRuleException(__('No driver worked on this day, so there is nothing to settle.'));
                }

                // Only the drivers of the day; a missing amount means nothing was handed in.
                $clean = [];

                foreach ($report['drivers'] as $driver) {
                    $id = (string) $driver['driver']['id'];
                    $clean[$id] = round(max(0, (float) ($handovers[$id] ?? 0)), 2);
                }

                $handovers = $clean;
            }

            $settlement->fill([
                'handovers' => $kind === SettlementKind::Driver ? $handovers : null,
                'cash_counted' => $kind === SettlementKind::Account ? $cashCounted : null,
                'carry_amount' => $kind === SettlementKind::Account ? $carryAmount : null,
                'note' => $note,
                'snapshot' => $report,
                'settled_at' => now(),
                'settled_by' => $by->id,
            ])->save();

            return $settlement;
        });

        Activity::log(
            "settlement.{$kind->value}.settled",
            "Settled the {$kind->value} report for {$date}",
            $settlement,
            ['date' => $date],
            $by,
        );

        return $settlement;
    }

    /**
     * Mark "Collect from customers" done for a day, even when some customers
     * paid only part. Nothing about the money changes: what is unpaid stays
     * owed (under "Receivables"). The amounts at this moment are kept.
     *
     * @param  array{to_receive: float, received: float, owed: float}  $amounts
     */
    public function closeCollection(string $date, User $by, array $amounts, ?string $note = null): DaySettlement
    {
        if ($date > today()->toDateString()) {
            throw new BusinessRuleException(__('A day that has not happened yet cannot be settled.'));
        }

        $settlement = DB::transaction(function () use ($date, $by, $amounts, $note) {
            $settlement = DaySettlement::query()->lockForUpdate()->firstOrNew(['kind' => SettlementKind::Collection, 'settlement_date' => $date]);

            if ($settlement->isSettled()) {
                throw new BusinessRuleException(__('Collection for this day is already marked done.'));
            }

            $settlement->fill([
                'note' => $note,
                'snapshot' => $amounts,
                'settled_at' => now(),
                'settled_by' => $by->id,
            ])->save();

            return $settlement;
        });

        Activity::log(
            'settlement.collection.settled',
            "Marked customer collection done for {$date}",
            $settlement,
            ['date' => $date, ...$amounts],
            $by,
        );

        return $settlement;
    }

    /** Open a settled day again, so it can be checked, changed and settled again. */
    public function unsettle(SettlementKind $kind, string $date, User $by): DaySettlement
    {
        $settlement = DaySettlement::for($kind, $date);

        if (! $settlement?->isSettled()) {
            throw new BusinessRuleException(__('This day is not settled.'));
        }

        // The amounts typed in stay, ready to edit; only the saved copy goes.
        $settlement->update([
            'settled_at' => null,
            'snapshot' => null,
            'unsettled_at' => now(),
            'unsettled_by' => $by->id,
        ]);

        Activity::log(
            "settlement.{$kind->value}.unsettled",
            "Unsettled the {$kind->value} report for {$date}",
            $settlement,
            ['date' => $date],
            $by,
        );

        return $settlement;
    }

    /**
     * @return array<string, mixed>
     */
    private function settlementPage(DaySettlement $settlement): array
    {
        return [
            'settled' => $settlement->isSettled(),
            'settled_at' => $settlement->settled_at?->toIso8601String(),
            'settled_by' => $settlement->settler?->name,
            'unsettled_at' => $settlement->unsettled_at?->toIso8601String(),
            'unsettled_by' => $settlement->unsettler?->name,
            'handovers' => (object) ($settlement->handovers ?? []),
            'cash_counted' => $settlement->cash_counted === null ? null : (float) $settlement->cash_counted,
            'carry_amount' => $settlement->carry_amount === null ? null : (float) $settlement->carry_amount,
            'note' => $settlement->note,
        ];
    }

    /**
     * The figures that matter, to tell whether a settled day has changed since.
     *
     * @param  array<string, mixed>  $report
     */
    private function fingerprint(SettlementKind $kind, array $report): string
    {
        $data = $kind === SettlementKind::Driver
            ? [
                $report['totals'] ?? [],
                array_map(fn (array $d) => [$d['driver']['id'], $d['totals'], $d['stock']], $report['drivers'] ?? []),
            ]
            : [
                $report['vendors']['totals'] ?? [],
                $report['customers']['totals'] ?? [],
                $report['drivers']['totals'] ?? [],
                $report['expenses']['totals'] ?? [],
                $report['salaries']['totals'] ?? [],
                // Not in days settled before money could be moved: then nothing was.
                [$report['cash']['moved_out'] ?? 0, $report['cash']['moved_in'] ?? 0],
            ];

        return md5((string) json_encode($this->normalise($data)));
    }

    /** Numbers as floats, so 5 and 5.0 (from JSON) compare the same. */
    private function normalise(mixed $value): mixed
    {
        return match (true) {
            is_array($value) => array_map(fn ($v) => $this->normalise($v), $value),
            // + 0.0 turns -0.0 into 0.0 (JSON keeps the sign, PHP compares them as different).
            is_int($value), is_float($value) => round((float) $value, 2) + 0.0,
            default => $value,
        };
    }
}
