<?php

namespace App\Services;

use App\Enums\ClearanceStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Enums\SettlementKind;
use App\Models\Customer;
use App\Models\DaySettlement;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * The accountant's daily collection list.
 *
 * Day 1 the drivers deliver and take whatever money customers hand over.
 * Day 2 the accountant opens the list for day 1 and sees:
 *
 *   1. every customer delivered to on that day: what they got, what they paid
 *      the driver, what is still due, and their older deliveries that are
 *      still unpaid or part paid;
 *   2. below that, every other customer who still owes money.
 *
 * Collecting is an ordinary payment (PaymentService::collect). A delivery that
 * is fully paid is closed; one that is part paid stays on the list, with what
 * is left, until it is paid in full.
 */
class CollectionService
{
    /** Day statuses with nothing left to collect for that day. */
    private const array DONE = ['closed', 'paid_to_driver'];

    /**
     * @return array<string, mixed>
     */
    public function day(string $date): array
    {
        $dayOrders = Order::query()
            ->with(['items' => fn ($q) => $q->orderBy('id'), 'trip.driver:id,name'])
            ->where('delivery_date', $date)
            ->whereIn('status', OrderStatus::delivered())
            ->orderBy('id')
            ->get();

        // Every delivery not fully paid, on any day.
        $unpaid = Order::query()
            ->with('items')
            ->whereIn('status', OrderStatus::delivered())
            ->whereColumn('paid_amount', '<', 'total_amount')
            ->orderBy('delivery_date')
            ->orderBy('id')
            ->get();

        $customers = Customer::query()->withBalance()->byRoute()->get()->keyBy('id');
        $deliveredIds = $dayOrders->pluck('customer_id')->unique();
        $owingIds = $customers
            ->filter(fn (Customer $c) => $c->balance() > 0 && ! $deliveredIds->contains($c->id))
            ->keys();

        $paidBy = $this->paidBySource(array_merge($dayOrders->modelKeys(), $unpaid->modelKeys()));
        $opening = $this->openingOutstanding($customers);
        $lastDelivery = $this->lastDelivery($owingIds->all());
        $today = today();

        $orderRow = fn (Order $order, bool $withItems) => $this->orderRow($order, $paidBy[$order->id] ?? [], $today, $withItems);

        // Both lists follow the delivery route, as $customers does.
        $delivered = $customers->keys()->intersect($deliveredIds)
            ->map(function (int $customerId) use ($customers, $dayOrders, $unpaid, $date, $opening, $orderRow): array {
                $customer = $customers[$customerId];
                $day = $dayOrders->where('customer_id', $customerId)->map(fn (Order $o) => $orderRow($o, true))->values();
                $earlier = $unpaid
                    ->where('customer_id', $customerId)
                    ->filter(fn (Order $o) => substr((string) $o->delivery_date, 0, 10) !== $date)
                    ->map(fn (Order $o) => $orderRow($o, false))
                    ->values();

                $dayTotals = [
                    'total' => round((float) $day->sum('total'), 2),
                    'paid_driver' => round((float) $day->sum('paid_driver'), 2),
                    'paid_office' => round((float) $day->sum('paid_office'), 2),
                    'paid_credit' => round((float) $day->sum('paid_credit'), 2),
                    // Taken off the day's bills for birds found dead after delivery.
                    'deducted' => round((float) $day->sum('deducted'), 2),
                    'outstanding' => round((float) $day->sum('outstanding'), 2),
                ];

                return [
                    ...$this->customerBlock($customer, $opening[$customerId] ?? 0.0, $earlier),
                    'orders' => $day->all(),
                    'day' => [...$dayTotals, 'status' => $this->dayStatus($dayTotals)],
                ];
            })
            ->values();

        $others = $owingIds
            ->map(fn (int $customerId) => [
                ...$this->customerBlock(
                    $customers[$customerId],
                    $opening[$customerId] ?? 0.0,
                    $unpaid->where('customer_id', $customerId)->map(fn (Order $o) => $orderRow($o, false))->values(),
                ),
                'last_delivery' => $lastDelivery[$customerId] ?? null,
            ])
            ->values();

        $collectedToday = Payment::query()
            ->where('source', PaymentSource::Collection)
            ->where('paid_on', $today->toDateString());

        return [
            'date' => $date,
            'delivered' => $delivered->all(),
            'others' => $others->all(),
            'drivers' => $this->drivers($date),
            'totals' => [
                'customers' => $delivered->count(),
                'orders' => $dayOrders->count(),
                'sales' => round((float) $delivered->sum('day.total'), 2),
                'paid_driver' => round((float) $delivered->sum('day.paid_driver'), 2),
                'paid_office' => round((float) $delivered->sum('day.paid_office'), 2),
                'paid_credit' => round((float) $delivered->sum('day.paid_credit'), 2),
                'deducted' => round((float) $delivered->sum('day.deducted'), 2),
                'day_outstanding' => round((float) $delivered->sum('day.outstanding'), 2),
                'customers_closed' => $delivered->whereIn('day.status', self::DONE)->count(),
                // What the customers of the day owe for older deliveries and old balances.
                'earlier_outstanding' => round((float) $delivered->sum(fn (array $c) => $c['earlier_outstanding'] + $c['opening_outstanding']), 2),
                'others' => $others->count(),
                'others_outstanding' => round((float) $others->sum('balance'), 2),
                // Everything every customer owes right now.
                'all_outstanding' => round((float) $customers->sum(fn (Customer $c) => max(0, $c->balance())), 2),
                'collected_today' => round((float) (clone $collectedToday)->sum('amount'), 2),
                'collected_today_receipts' => (clone $collectedToday)->distinct()->count('receipt'),
            ],
        ];
    }

    /**
     * The list of a day for the PDF: everything day() has, and the orders of that
     * day still to be delivered, with what the bill should be. A customer who only
     * waits for a delivery comes under "coming", with what they owe from before.
     *
     * @return array<string, mixed>
     */
    public function sheet(string $date): array
    {
        $day = $this->day($date);

        $open = Order::query()
            ->with(['items' => fn ($q) => $q->orderBy('id'), 'trip.driver:id,name'])
            ->where('delivery_date', $date)
            ->whereIn('status', OrderStatus::open())
            ->orderBy('id')
            ->get()
            ->groupBy('customer_id')
            ->map(fn (Collection $orders) => $orders->map(fn (Order $order) => [
                'number' => $order->number(),
                'driver' => $order->trip?->driver?->name,
                'note' => $order->note,
                'expected' => $order->estimatedAmount(),
                'items' => $order->items->map(fn (OrderItem $item) => [
                    'poultry_type' => $item->poultry_type->value,
                    'quantity' => (float) $item->quantity,
                    'kg_per_maund' => (float) $item->kg_per_maund,
                    'rate' => $item->rate === null ? null : $item->netRate(),
                ])->all(),
            ])->values()->all());

        $withOpen = function (array $block) use ($open): array {
            $orders = $open[$block['customer']['id']] ?? [];

            return [...$block, 'open' => $orders, 'expected' => round(array_sum(array_column($orders, 'expected')), 2)];
        };

        /** @var list<array<string, mixed>> $deliveredBlocks */
        $deliveredBlocks = $day['delivered'];
        /** @var list<array<string, mixed>> $otherBlocks */
        $otherBlocks = $day['others'];

        $delivered = collect($deliveredBlocks)->map($withOpen);
        $others = collect($otherBlocks)->keyBy('customer.id');

        $coming = Customer::query()
            ->withBalance()
            ->byRoute()
            ->whereIn('id', $open->keys()->diff($delivered->pluck('customer.id')))
            ->get()
            // Whoever owes nothing has no block yet.
            ->map(fn (Customer $c) => $withOpen($others[$c->id] ?? [...$this->customerBlock($c, 0.0, collect()), 'last_delivery' => null]))
            ->values();
        $others = $others->except($coming->pluck('customer.id')->all())->map($withOpen)->values();

        return [
            ...$day,
            'delivered' => $delivered->all(),
            'coming' => $coming->all(),
            'others' => $others->all(),
            'totals' => [
                ...$day['totals'],
                'others' => $others->count(),
                'others_outstanding' => round((float) $others->sum('balance'), 2),
                'expected' => round((float) $delivered->sum('expected') + (float) $coming->sum('expected'), 2),
                'coming' => $coming->count(),
                'coming_outstanding' => round((float) $coming->sum(fn (array $c) => max(0, $c['balance'])), 2),
            ],
        ];
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $unpaid  other deliveries not fully paid
     * @return array<string, mixed>
     */
    private function customerBlock(Customer $customer, float $opening, Collection $unpaid): array
    {
        return [
            'customer' => [
                'id' => $customer->id,
                'name' => $customer->name,
                'phone' => $customer->phone,
                'phone_display' => $customer->phoneDisplay(),
                'area' => $customer->area,
                'address' => $customer->address,
                'over_limit' => $customer->isOverLimit(),
            ],
            // Everything owed right now (negative = paid in advance).
            'balance' => $customer->balance(),
            // Old balance from before the system that is still unpaid.
            'opening_outstanding' => $opening,
            'earlier' => $unpaid->all(),
            'earlier_outstanding' => round((float) $unpaid->sum('outstanding'), 2),
        ];
    }

    /**
     * @param  array<string, float>  $paid  how this order was paid: driver / office / credit / waiting
     * @return array<string, mixed>
     */
    private function orderRow(Order $order, array $paid, CarbonInterface $today, bool $withItems): array
    {
        $row = [
            'id' => $order->id,
            'number' => $order->number(),
            'delivery_date' => $order->delivery_date,
            'days_ago' => (int) Carbon::parse($order->delivery_date)->diffInDays($today),
            'total' => (float) $order->total_amount,
            'paid' => (float) $order->paid_amount,
            // Taken by the driver at the door, and collected later by the office.
            'paid_driver' => round($paid['driver'] ?? 0, 2),
            'paid_office' => round($paid['office'] ?? 0, 2),
            // Money the customer already had with us before this delivery (an advance,
            // or credit for dead birds on an earlier one).
            'paid_credit' => round($paid['credit'] ?? 0, 2),
            // Taken off the bill for birds found dead after the delivery ("total" is after it).
            'deducted' => $order->deadAmount(),
            'dead_note' => $order->dead_note,
            // Cheques and transfers counted as paid but not in the account yet.
            'waiting' => round($paid['waiting'] ?? 0, 2),
            'outstanding' => $order->outstanding(),
            'payment_status' => $order->paymentStatus(),
        ];

        if ($withItems) {
            $row['status'] = $order->status->value;
            $row['driver'] = $order->trip?->driver?->name;
        }

        // Always sent: the "Dead birds" pop-up works on any delivery in the list.
        $row['items'] = $order->items->map(fn (OrderItem $item) => [
            'id' => $item->id,
            'poultry_type' => $item->poultry_type->value,
            'quantity' => (float) $item->delivered_quantity,
            // Found dead by the customer: stored like the quantity, and as they weighed it.
            'dead_quantity' => (float) $item->dead_quantity,
            'dead_weight' => (float) $item->weightOf($item->dead_quantity),
            // Broiler: the kg this customer gets for a maund.
            'kg_per_maund' => (float) $item->kg_per_maund,
            // Taken off for them, typed by hand; null = by the rate.
            'manual_dead_amount' => $item->manual_dead_amount === null ? null : (float) $item->manual_dead_amount,
            'rate' => $item->rate === null ? null : $order->billedRate($item),
            'amount' => (float) $item->amount,
        ])->values()->all();

        return $row;
    }

    /**
     * "closed": nothing left on the day's deliveries (the accountant took some of it);
     * "paid_to_driver": the customer paid the driver everything at the door;
     * "partial" or "unpaid" otherwise.
     *
     * @param  array{total: float, paid_driver: float, paid_office: float, paid_credit: float, deducted: float, outstanding: float}  $day
     */
    private function dayStatus(array $day): string
    {
        return match (true) {
            $day['outstanding'] <= 0 && $day['paid_office'] + $day['paid_credit'] <= 0 && $day['paid_driver'] > 0 => 'paid_to_driver',
            $day['outstanding'] <= 0 => 'closed',
            $day['paid_driver'] + $day['paid_office'] + $day['paid_credit'] > 0 => 'partial',
            default => 'unpaid',
        };
    }

    /**
     * How each order was paid: order id => [driver, office, credit, waiting].
     * "credit" is money paid before the delivery day: it was already with us.
     *
     * @param  array<int, mixed>  $orderIds
     * @return array<int, array<string, float>>
     */
    private function paidBySource(array $orderIds): array
    {
        if ($orderIds === []) {
            return [];
        }

        $result = [];

        Payment::query()
            ->join('orders', 'orders.id', '=', 'payments.order_id')
            ->selectRaw('payments.order_id, payments.source, payments.status, payments.paid_on, orders.delivery_date, SUM(payments.amount) as total')
            ->whereIn('payments.order_id', array_unique($orderIds))
            ->groupBy('payments.order_id', 'payments.source', 'payments.status', 'payments.paid_on', 'orders.delivery_date')
            ->toBase()
            ->get()
            ->each(function ($row) use (&$result) {
                $id = (int) $row->order_id;
                $key = match (true) {
                    substr((string) $row->paid_on, 0, 10) < substr((string) $row->delivery_date, 0, 10) => 'credit',
                    $row->source === PaymentSource::Delivery->value => 'driver',
                    default => 'office',
                };
                $result[$id][$key] = ($result[$id][$key] ?? 0) + (float) $row->total;

                if ($row->status === ClearanceStatus::Pending->value) {
                    $result[$id]['waiting'] = ($result[$id]['waiting'] ?? 0) + (float) $row->total;
                }
            });

        return $result;
    }

    /**
     * The unpaid part of each customer's opening balance (see Customer::openingOutstanding()),
     * for every customer at once.
     *
     * @param  Collection<int, Customer>  $customers
     * @return array<int, float>
     */
    private function openingOutstanding(Collection $customers): array
    {
        $withOpening = $customers->filter(fn (Customer $c) => (float) $c->opening_balance > 0);

        if ($withOpening->isEmpty()) {
            return [];
        }

        $paid = Payment::query()
            ->selectRaw('customer_id, SUM(amount) as total')
            ->whereNull('order_id')
            ->whereIn('customer_id', $withOpening->keys())
            ->groupBy('customer_id')
            ->toBase()
            ->pluck('total', 'customer_id');

        return $withOpening
            ->map(fn (Customer $c) => max(0, round((float) $c->opening_balance - (float) ($paid[$c->id] ?? 0), 2)))
            ->all();
    }

    /**
     * @param  array<int, int>  $customerIds
     * @return array<int, string>
     */
    private function lastDelivery(array $customerIds): array
    {
        if ($customerIds === []) {
            return [];
        }

        return Order::query()
            ->selectRaw('customer_id, MAX(delivery_date) as last_date')
            ->whereIn('customer_id', $customerIds)
            ->whereIn('status', OrderStatus::delivered())
            ->groupBy('customer_id')
            ->toBase()
            ->pluck('last_date', 'customer_id')
            ->map(fn ($d) => substr((string) $d, 0, 10))
            ->all();
    }

    /**
     * Money each driver took at the door on the day, and what they handed in
     * (once the driver settlement for that day is settled).
     *
     * A collection at the door can spill onto a customer's older deliveries;
     * the whole receipt counts for the driver of the delivery it was taken on.
     *
     * @return array{rows: list<array<string, mixed>>, settled: bool}
     */
    private function drivers(string $date): array
    {
        $payments = Payment::query()
            ->with('order.trip.driver:id,name')
            ->where('source', PaymentSource::Delivery)
            ->where('paid_on', $date)
            ->orderBy('id')
            ->get();

        $settlement = DaySettlement::for(SettlementKind::Driver, $date);
        $handovers = $settlement?->isSettled() ? ($settlement->handovers ?? []) : null;

        $rows = $payments
            ->groupBy('receipt')
            ->map(fn (Collection $receipt) => [
                'driver' => $receipt->first()?->order?->trip?->driver,
                'total' => (float) $receipt->sum('amount'),
                'cash' => (float) $receipt->filter(fn (Payment $p) => $p->method === PaymentMethod::Cash)->sum('amount'),
            ])
            ->groupBy(fn (array $r) => $r['driver']->id ?? 0)
            ->map(function (Collection $group, int $driverId) use ($handovers): array {
                $cash = round((float) $group->sum('cash'), 2);
                $handed = $handovers === null || $driverId === 0 ? null : round((float) ($handovers[$driverId] ?? 0), 2);

                return [
                    'driver_id' => $driverId ?: null,
                    'name' => $group->first()['driver']->name ?? null,
                    'received' => round((float) $group->sum('total'), 2),
                    'cash' => $cash,
                    'other' => round((float) $group->sum('total') - $cash, 2),
                    'handed_over' => $handed,
                    'difference' => $handed === null ? null : round($handed - $cash, 2),
                ];
            })
            ->sortBy('name')
            ->values()
            ->all();

        return ['rows' => $rows, 'settled' => $handovers !== null];
    }
}
