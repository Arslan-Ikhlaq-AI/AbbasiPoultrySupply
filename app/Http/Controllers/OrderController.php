<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Controllers\Concerns\GivesWork;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\DeadBirdsRequest;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\OrderRequest;
use App\Http\Resources\OrderResource;
use App\Http\Resources\TripResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Services\OrderCoverService;
use App\Services\OrderService;
use App\Services\OrderSplitService;
use App\Services\StockService;
use App\Services\TripService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The central place for customer orders: create, edit, give to a driver (which
 * puts them on the driver's phone) and follow delivery and payment status.
 */
class OrderController extends Controller
{
    use GivesWork;
    use WorksWithDates;

    public function index(Request $request, OrderService $service, TripService $trips, StockService $stock, OrderCoverService $covers): Response
    {
        $date = $this->dateFrom($request);

        $orders = Order::query()
            ->with('customer', 'items', 'trip.driver', 'trip.vehicle')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->orderByRaw("CASE status WHEN 'needs_confirmation' THEN 0 ELSE 1 END")
            ->byCustomerRoute()
            ->orderBy('id')
            ->get();

        $covers->describe($orders);

        $live = $orders->where('status', '!=', OrderStatus::Cancelled);
        $delivered = $live->filter(fn (Order $o) => $o->status->isDelivered());
        $demand = $service->demand($date);

        return Inertia::render('orders/index', [
            ...$this->dateNav($date),
            'orders' => OrderResource::collection($orders)->resolve($request),
            'trips' => TripResource::collection($trips->number(
                Trip::query()->with('driver', 'vehicle')->where('trip_date', $date)->orderBy('id')->get(),
            ))->resolve($request),
            // What each trip still has on its vehicle, and what it still has to deliver: the weight loss
            // suggested when a delivery is short, or when the last customer took less than the vehicle should still have.
            'onVehicle' => $stock->unsettledTripStock(tripIds: $orders->pluck('trip_id')->filter()->unique()->values()->all())
                ->map(fn (array $row) => [
                    ...$row,
                    'to_deliver' => round((float) $orders
                        ->filter(fn (Order $o) => $o->trip_id === $row['trip_id'] && $o->status->isOpen())
                        ->flatMap(fn (Order $o) => $o->items)
                        ->where('poultry_type', PoultryType::from($row['poultry_type']))
                        ->sum(fn (OrderItem $i) => (float) $i->quantity), 2),
                ]),
            ...$this->fleetOptions(),
            // The rate we sell at on this day, per type, and whether it was set for this day.
            'sellingRates' => SellingRate::forDay($date),
            'summary' => [
                'total' => $live->count(),
                // Made before the day's rate was set: cannot go to a driver yet.
                'rate_pending' => $live->filter(fn (Order $o) => $o->ratePending())->count(),
                'needs_confirmation' => $live->where('status', OrderStatus::NeedsConfirmation)->count(),
                'open' => $live->filter(fn (Order $o) => $o->status->isOpen())->count(),
                'delivered' => $delivered->count(),
                'failed' => $live->where('status', OrderStatus::Failed)->count(),
                'billed' => round($delivered->sum(fn (Order $o) => (float) $o->total_amount), 2),
                'collected' => round($delivered->sum(fn (Order $o) => (float) $o->paid_amount), 2),
                'outstanding' => round($delivered->sum(fn (Order $o) => $o->outstanding()), 2),
                'demand' => collect(PoultryType::cases())->mapWithKeys(fn (PoultryType $type) => [
                    $type->value => (float) ($demand[$type->value] ?? 0),
                ]),
            ],
        ]);
    }

    /** The full-page form for a new order. ?customer= picks the customer, ?date= the day. */
    public function create(Request $request): Response
    {
        $date = $this->dateFrom($request);

        return Inertia::render('orders/form', [
            'order' => null,
            'date' => $date,
            'today' => today()->toDateString(),
            'customers' => $this->customerOptions(),
            'customerId' => $request->integer('customer') ?: null,
            'usualDiscounts' => null,
            'usualKgPerMaund' => null,
            'sellingRates' => SellingRate::forDay($date),
        ]);
    }

    /**
     * The quick sheet: every customer in a row and a quantity box per type, so
     * the whole day's orders are typed and saved in one go.
     */
    public function quick(Request $request, OrderCoverService $covers): Response
    {
        $date = $this->dateFrom($request);

        // The parts of a split order count together.
        $sum = function (iterable $orders) use ($covers): array {
            $ordered = $covers->ordered($orders);

            return collect(PoultryType::cases())->mapWithKeys(fn (PoultryType $type) => [$type->value => (float) ($ordered[$type->value] ?? 0)])->all();
        };

        $ordered = Order::query()
            ->with('items')
            ->where('delivery_date', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->get()
            ->groupBy('customer_id');

        // What each customer took the last time, to fill the sheet with one button.
        $last = Order::query()
            ->with('items')
            ->where('delivery_date', '<', $date)
            ->where('delivery_date', '>=', Carbon::parse($date)->subDays(30)->toDateString())
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderByDesc('delivery_date')
            ->orderByDesc('id')
            ->get()
            ->groupBy('customer_id')
            ->map(fn (Collection $theirs) => $theirs->filter(fn (Order $o) => $o->rootId() === $theirs->first()?->rootId()));

        return Inertia::render('orders/quick', [
            ...$this->dateNav($date),
            'customers' => Customer::query()->active()->regular()->byRoute()->get()->map(fn (Customer $customer) => [
                'id' => $customer->id,
                'name' => $customer->name,
                'area' => $customer->area,
                // The kg of broiler they get for a maund; can be changed for this order.
                'kg_per_maund' => (float) $customer->broiler_kg_per_maund,
                // Already ordered for this day (kg / pieces per type), or null.
                'ordered' => $ordered->has($customer->id) ? $sum($ordered[$customer->id]) : null,
                'last' => $last->has($customer->id) ? $sum($last[$customer->id]) : null,
            ])->values(),
            'sellingRates' => SellingRate::forDay($date),
        ]);
    }

    /** Save the quick sheet: one order per customer that has a quantity. */
    public function storeQuick(Request $request, OrderService $service): RedirectResponse
    {
        $data = $request->validate([
            'delivery_date' => ['required', 'date_format:Y-m-d'],
            'rows' => ['required', 'array', 'min:1', 'max:500'],
            'rows.*.customer_id' => ['required', 'integer', 'distinct', 'exists:customers,id'],
            'rows.*.items' => ['required', 'array', 'min:1', 'max:'.count(PoultryType::cases())],
            'rows.*.items.*.poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'rows.*.items.*.quantity' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'rows.*.items.*.unit' => ['nullable', Rule::enum(Unit::class)],
            // Broiler, for this order only. Empty = the customer's usual one.
            'rows.*.kg_per_maund' => ['nullable', ...Unit::deliveryKgRules()],
        ], attributes: ['rows.*.kg_per_maund' => __('kg per maund')]);

        $count = DB::transaction(function () use ($data, $service, $request): int {
            foreach ($data['rows'] as $row) {
                $items = array_map(function (array $item) use ($row): array {
                    $type = PoultryType::from($item['poultry_type']);
                    $unit = Unit::tryFrom((string) ($item['unit'] ?? ''));

                    return [
                        'poultry_type' => $type,
                        'quantity' => $type->toBase((float) $item['quantity'], $unit !== null && $type->allows($unit) ? $unit : $type->tradeUnit()),
                        'kg_per_maund' => isset($row['kg_per_maund']) ? (float) $row['kg_per_maund'] : null,
                    ];
                }, array_values($row['items']));

                $service->create($this->one(Customer::class, $row['customer_id']), $data['delivery_date'], $items, null, 'manual', $request->user());
            }

            return count($data['rows']);
        });

        $this->toast($count === 1 ? __('1 order saved.') : __(':count orders saved.', ['count' => $count]));

        return to_route('orders.index', ['date' => $data['delivery_date']]);
    }

    /** The same orders as on the last day that had any, for customers who have none yet. */
    public function copy(Request $request, OrderService $service): RedirectResponse
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d']]);

        $count = $service->copyLastDay($data['date'], $request->user());

        $this->toast($count === 0
            ? __('Every customer of the last day already has an order.')
            : ($count === 1 ? __('1 order copied from the last day.') : __(':count orders copied from the last day.', ['count' => $count])), $count === 0 ? 'info' : 'success');

        return to_route('orders.index', ['date' => $data['date']]);
    }

    /** Divide an order over two vehicles: this much goes with another driver (or nobody yet). */
    public function split(Request $request, Order $order, OrderSplitService $splits): RedirectResponse
    {
        $data = $request->validate([
            'items' => ['required', 'array'],
            'items.*.id' => ['required', 'integer'],
            'items.*.poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'items.*.quantity' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'items.*.unit' => ['nullable', Rule::enum(Unit::class)],
            // Broiler typed in kg: what this customer gets on the scale.
            'items.*.weight' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'trip_id' => ['nullable', 'integer', 'exists:trips,id'],
        ], attributes: ['items.*.quantity' => __('quantity'), 'items.*.weight' => __('quantity')]);

        $quantities = [];

        foreach ($data['items'] as $row) {
            $item = $order->items->firstWhere('id', (int) $row['id']);

            if ($item !== null && isset($row['weight'])) {
                $quantities[$item->id] = $item->fromWeight((float) $row['weight']);
            } elseif ($item !== null) {
                $unit = Unit::tryFrom((string) ($row['unit'] ?? ''));
                $quantities[$item->id] = $item->poultry_type->toBase((float) ($row['quantity'] ?? 0), $unit !== null && $item->poultry_type->allows($unit) ? $unit : $item->poultry_type->tradeUnit());
            }
        }

        $part = $splits->split($order, $quantities, $this->maybe(Trip::class, $data['trip_id'] ?? null), $request->user());

        $this->toast($part->trip === null
            ? __('Order split. Give the second part to a driver.')
            : __('Order split. :name brings the second part.', ['name' => $part->trip->driver->name]));

        return back();
    }

    /** Put a part back into its order. */
    public function join(Request $request, Order $order, OrderSplitService $splits): RedirectResponse
    {
        $splits->join($order, $request->user());

        $this->toast(__('The order is in one piece again.'));

        return back();
    }

    /** The driver came short: another driver brings the rest. */
    public function sendRest(Request $request, Order $order, OrderSplitService $splits): RedirectResponse
    {
        $data = $request->validate(['trip_id' => ['nullable', 'integer', 'exists:trips,id']]);
        $part = $splits->sendRest($order, $this->maybe(Trip::class, $data['trip_id'] ?? null), $request->user());

        $this->toast($part->trip === null
            ? __('The rest is a new delivery. Give it to a driver.')
            : __(':name brings the rest.', ['name' => $part->trip->driver->name]));

        return back();
    }

    /** The same form, filled in with an order that has not gone out yet. */
    public function edit(Request $request, Order $order): Response|RedirectResponse
    {
        if (! $order->status->isOpen()) {
            $this->toast(__('This order is already :status and cannot be changed.', ['status' => strtolower(__($order->status->label()))]), 'error');

            return to_route('orders.index', ['date' => $order->delivery_date]);
        }

        $order->load('customer', 'items', 'trip.driver', 'trip.vehicle');
        // The form can switch day; the rates follow the day being looked at.
        $date = $this->dateFrom($request, default: $order->delivery_date);

        return Inertia::render('orders/form', [
            'order' => (new OrderResource($order))->resolve($request),
            'date' => $date,
            'today' => today()->toDateString(),
            'customers' => [],
            'customerId' => $order->customer_id,
            // The customer's usual discount, offered again on the form.
            'usualDiscounts' => $order->customer->discounts(),
            'usualKgPerMaund' => (float) $order->customer->broiler_kg_per_maund,
            'sellingRates' => SellingRate::forDay($date),
        ]);
    }

    public function store(OrderRequest $request, OrderService $service): RedirectResponse
    {
        $data = $request->validated();
        $customer = $this->one(Customer::class, $data['customer_id']);

        $order = $service->create($customer, $data['delivery_date'], $request->items(), $data['note'] ?? null, by: $request->user());

        $this->toast(__('Order :number saved for :name.', ['number' => $order->number(), 'name' => $customer->name]));

        return to_route('orders.index', ['date' => $order->delivery_date]);
    }

    public function update(OrderRequest $request, Order $order, OrderService $service): RedirectResponse
    {
        $data = $request->validated();

        $service->update($order, $data['delivery_date'], $request->items(), $data['note'] ?? null);
        $service->confirm($order); // editing it means someone has checked it

        $this->toast(__('Order :number updated.', ['number' => $order->number()]));

        return to_route('orders.index', ['date' => $order->delivery_date]);
    }

    public function confirm(Order $order, OrderService $service): RedirectResponse
    {
        $service->confirm($order);

        $this->toast(__('Order :number confirmed.', ['number' => $order->number()]));

        return back();
    }

    public function cancel(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $service->cancel($order, $request->user());

        $this->toast(__('Order :number cancelled.', ['number' => $order->number()]));

        return back();
    }

    /** Delete an order for good; money paid on it moves to the customer's other deliveries. */
    public function destroy(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $number = $order->number();
        $service->delete($order, $request->user());

        $this->toast(__('Order :number deleted.', ['number' => $number]));

        return back();
    }

    public function start(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $service->start($order, $request->user());

        $this->toast(__('Order :number is on the way.', ['number' => $order->number()]));

        return back();
    }

    public function deliver(DeliverOrderRequest $request, Order $order, OrderService $service): RedirectResponse
    {
        $order = $service->deliver(
            $order,
            $request->quantities($order),
            $request->amountCollected(),
            $request->paymentMethod(),
            $request->user(),
            $request->validated('note'),
            $request->partial(),
            $request->emptied($order),
            $request->bill(),
            $request->rates(),
            $request->losses($order),
        );

        $this->toast(__('Order :number marked as :status.', ['number' => $order->number(), 'status' => strtolower(__($order->status->label()))]));

        return back();
    }

    public function fail(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        $service->fail($order, $data['reason'], $request->user());

        $this->toast(__('Order :number marked as failed.', ['number' => $order->number()]), 'warning');

        return back();
    }

    public function reopen(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $service->reopen($order, $request->user());

        $this->toast(__('Order :number is pending again.', ['number' => $order->number()]));

        return back();
    }

    /** Correct the selling rate on an order (also after delivery). */
    public function rates(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['required', 'integer'],
            'items.*.rate' => ['required', 'numeric', 'min:0', 'max:100000'],
            'items.*.discount' => ['nullable', 'numeric', 'min:0', 'max:100000'],
        ]);

        $rates = [];
        $discounts = [];

        foreach ($request->array('items') as $row) {
            $rates[(int) $row['id']] = (float) $row['rate'];

            if (isset($row['discount']) && $row['discount'] !== '') {
                $discounts[(int) $row['id']] = (float) $row['discount'];
            }
        }

        $service->updateRates($order, $rates, $discounts);

        $this->toast(__('Rates on order :number updated.', ['number' => $order->number()]));

        return back();
    }

    /** Type the bill by hand, before or after delivery (or put it back to the rate). */
    public function bill(Request $request, Order $order, OrderService $service): RedirectResponse
    {
        $data = $request->validate([
            'manual_bill' => ['required', 'boolean'],
            'bill_amount' => ['required_if_accepted:manual_bill', 'nullable', 'numeric', 'min:0', 'max:999999999'],
        ]);

        $manual = $request->boolean('manual_bill');
        $order = $service->setBill($order, $manual ? (float) $data['bill_amount'] : null, $request->user());

        $this->toast($manual
            ? __('The bill of order :number is now Rs :amount.', ['number' => $order->number(), 'amount' => number_format((float) $order->manual_amount)])
            : __('The bill of order :number follows the rate again.', ['number' => $order->number()]));

        return back();
    }

    /**
     * The customer called after the delivery: some birds were dead. They come
     * off the bill; money already paid above the new bill becomes their credit.
     */
    public function dead(DeadBirdsRequest $request, Order $order, OrderService $service): RedirectResponse
    {
        $order->load('items');
        $paid = (float) $order->paid_amount;

        $order = $service->reportDead($order, $request->quantities($order), $request->note(), $request->user(), $request->amounts());

        $deducted = $order->deadAmount();
        $credited = max(0, round($paid - (float) $order->paid_amount, 2));

        $this->toast(match (true) {
            $deducted <= 0 => __('The dead birds deduction on order :number was removed.', ['number' => $order->number()]),
            $credited > 0 => __('Rs :amount taken off order :number. Rs :credit was already paid, so it is now the customer\'s credit.', [
                'amount' => number_format($deducted),
                'number' => $order->number(),
                'credit' => number_format($credited),
            ]),
            default => __('Rs :amount taken off order :number for dead birds.', ['amount' => number_format($deducted), 'number' => $order->number()]),
        });

        return back();
    }

    /**
     * Give the selected orders to a trip, or to a driver (their trip for the day,
     * made now when there is none). With neither they are taken back.
     */
    public function assign(Request $request, OrderService $service): RedirectResponse
    {
        $data = $request->validate([
            'order_ids' => ['required', 'array', 'min:1'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
            ...$this->targetRules(),
        ]);

        [$trip, $count] = DB::transaction(function () use ($data, $request, $service): array {
            $orders = Order::query()->findMany($data['order_ids']);
            $trip = $this->targetTrip($data, (string) $orders->first()?->delivery_date, $request->user());

            return [$trip, $service->assign($orders, $trip, $request->user())];
        });

        $this->toast($trip ? __(':count order(s) given to :name.', ['count' => $count, 'name' => $trip->driver->name]) : __(':count order(s) taken back from the driver.', ['count' => $count]));

        return back();
    }

    /**
     * Active customers for the customer picker, without those who already had an
     * order made today (a cancelled order does not count). It is the day the order
     * was made that matters, not its delivery day: that is usually tomorrow.
     *
     * @return list<array{id: int, name: string, phone_display: string, area: string|null, discounts: array<string, mixed>, kg_per_maund: float}>
     */
    private function customerOptions(): array
    {
        $customers = Customer::query()
            ->active()
            ->whereDoesntHave('orders', fn ($q) => $q
                ->where('created_at', '>=', today())
                ->where('created_at', '<', today()->addDay())
                ->where('status', '!=', OrderStatus::Cancelled))
            ->byRoute()
            ->get();

        return $customers->map(fn (Customer $c) => [
            'id' => $c->id,
            'name' => $c->name,
            'phone_display' => $c->phoneDisplay(),
            'area' => $c->area,
            'discounts' => $c->discounts(),
            'kg_per_maund' => (float) $c->broiler_kg_per_maund,
        ])->all();
    }

    public function sellingRate(Request $request, OrderService $service): RedirectResponse
    {
        $data = $request->validate([
            'rate_date' => ['required', 'date_format:Y-m-d'],
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'rate' => ['required', 'numeric', 'gt:0', 'max:100000'],
        ]);

        $type = PoultryType::from($data['poultry_type']);
        $service->setSellingRate($type, $data['rate_date'], (float) $data['rate'], $request->user());

        $this->toast(__(':type selling rate saved.', ['type' => __($type->label())]));

        return back();
    }
}
