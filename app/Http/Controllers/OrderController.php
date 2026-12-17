<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\GivesWork;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\OrderRequest;
use App\Http\Resources\OrderResource;
use App\Http\Resources\TripResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Services\OrderService;
use App\Services\TripService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The central place for customer orders: create, edit, assign, send to
 * drivers and follow delivery and payment status.
 */
class OrderController extends Controller
{
    use GivesWork;
    use WorksWithDates;

    public function index(Request $request, OrderService $service, TripService $trips): Response
    {
        $date = $this->dateFrom($request);

        $orders = Order::query()
            ->with('customer', 'items', 'trip.driver', 'trip.vehicle')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->orderByRaw("CASE status WHEN 'needs_confirmation' THEN 0 ELSE 1 END")
            ->orderBy('id')
            ->get();

        $live = $orders->where('status', '!=', OrderStatus::Cancelled);
        $delivered = $live->filter(fn (Order $o) => $o->status->isDelivered());
        $demand = $service->demand($date);

        return Inertia::render('orders/index', [
            ...$this->dateNav($date),
            'orders' => OrderResource::collection($orders)->resolve($request),
            'trips' => TripResource::collection($trips->number(
                Trip::query()->with('driver', 'vehicle')->where('trip_date', $date)->orderBy('id')->get(),
            ))->resolve($request),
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
            'sellingRates' => SellingRate::forDay($date),
        ]);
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

    /** Push the selected orders to the drivers' mobile app. */
    public function send(Request $request, OrderService $service): RedirectResponse
    {
        $data = $request->validate([
            'order_ids' => ['required', 'array', 'min:1'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
        ]);

        $count = $service->send(Order::query()->findMany($data['order_ids']), $request->user());

        $this->toast($count > 0 ? __(':count order(s) sent to the drivers.', ['count' => $count]) : __('Nothing to send.'), $count > 0 ? 'success' : 'info');

        return back();
    }

    /**
     * Active customers for the customer picker, without those who already had an
     * order made today (a cancelled order does not count). It is the day the order
     * was made that matters, not its delivery day: that is usually tomorrow.
     *
     * @return list<array{id: int, name: string, phone_display: string, area: string|null}>
     */
    private function customerOptions(): array
    {
        $customers = Customer::query()
            ->active()
            ->whereDoesntHave('orders', fn ($q) => $q
                ->where('created_at', '>=', today())
                ->where('created_at', '<', today()->addDay())
                ->where('status', '!=', OrderStatus::Cancelled))
            ->orderBy('name')
            ->get();

        return $customers->map(fn (Customer $c) => [
            'id' => $c->id,
            'name' => $c->name,
            'phone_display' => $c->phoneDisplay(),
            'area' => $c->area,
            'discounts' => $c->discounts(),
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
