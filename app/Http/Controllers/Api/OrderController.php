<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\GivesWork;
use App\Http\Controllers\Controller;
use App\Http\Requests\DeadBirdsRequest;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\OrderRequest;
use App\Http\Resources\OrderResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\SellingRate;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class OrderController extends Controller
{
    use GivesWork;

    public function __construct(private readonly OrderService $orders) {}

    /** GET /orders?date=&from=&to=&status=&customer_id=&trip_id=&unpaid=1 */
    public function index(Request $request): AnonymousResourceCollection
    {
        $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', Rule::enum(OrderStatus::class)],
        ]);

        return OrderResource::collection(
            Order::query()
                ->with('customer', 'items', 'trip.driver', 'trip.vehicle')
                ->when($request->query('date'), fn ($q, $date) => $q->where('delivery_date', $date))
                ->when($request->query('from'), fn ($q, $from) => $q->where('delivery_date', '>=', $from))
                ->when($request->query('to'), fn ($q, $to) => $q->where('delivery_date', '<=', $to))
                ->when($request->query('status'), fn ($q, $status) => $q->where('status', $status))
                ->when($request->integer('customer_id'), fn ($q, $id) => $q->where('customer_id', $id))
                ->when($request->integer('trip_id'), fn ($q, $id) => $q->where('trip_id', $id))
                ->when($request->boolean('unpaid'), fn ($q) => $q->whereIn('status', OrderStatus::delivered())->whereColumn('paid_amount', '<', 'total_amount'))
                ->orderByDesc('delivery_date')
                ->orderByDesc('id')
                ->paginate(min(200, max(1, $request->integer('per_page', 50)))),
        );
    }

    public function store(OrderRequest $request): JsonResponse
    {
        $data = $request->validated();

        $order = $this->orders->create(
            $this->one(Customer::class, $data['customer_id']),
            $data['delivery_date'],
            $request->items(),
            $data['note'] ?? null,
            by: $request->user(),
        );

        return $this->resource($order)->response()->setStatusCode(201);
    }

    public function show(Order $order): OrderResource
    {
        return $this->resource($order);
    }

    public function update(OrderRequest $request, Order $order): OrderResource
    {
        $data = $request->validated();

        return $this->resource($this->orders->update($order, $data['delivery_date'], $request->items(), $data['note'] ?? null));
    }

    public function confirm(Order $order): OrderResource
    {
        return $this->resource($this->orders->confirm($order));
    }

    public function cancel(Request $request, Order $order): OrderResource
    {
        return $this->resource($this->orders->cancel($order, $request->user()));
    }

    /** DELETE /orders/{order}  Money paid on it moves to the customer's other deliveries. */
    public function destroy(Request $request, Order $order): JsonResponse
    {
        $this->orders->delete($order, $request->user());

        return response()->json(null, 204);
    }

    public function start(Request $request, Order $order): OrderResource
    {
        return $this->resource($this->orders->start($order, $request->user()));
    }

    public function deliver(DeliverOrderRequest $request, Order $order): OrderResource
    {
        return $this->resource($this->orders->deliver(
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
        ));
    }

    public function fail(Request $request, Order $order): OrderResource
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        return $this->resource($this->orders->fail($order, $data['reason'], $request->user()));
    }

    /** POST /orders/{order}/dead  {items: [{id, dead_quantity, dead_amount?}], note}: birds found dead come off the bill. */
    public function dead(DeadBirdsRequest $request, Order $order): OrderResource
    {
        return $this->resource($this->orders->reportDead(
            $order->load('items'),
            $request->quantities($order),
            $request->note(),
            $request->user(),
            $request->amounts(),
        ));
    }

    public function reopen(Request $request, Order $order): OrderResource
    {
        return $this->resource($this->orders->reopen($order, $request->user()));
    }

    /** POST /orders/assign  {order_ids: [1,2], trip_id: 5|null} */
    public function assign(Request $request): JsonResponse
    {
        $data = $request->validate([
            'order_ids' => ['required', 'array', 'min:1'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
            ...$this->targetRules(),
        ]);

        return DB::transaction(function () use ($data, $request): JsonResponse {
            $orders = Order::query()->findMany($data['order_ids']);
            $trip = $this->targetTrip($data, (string) $orders->first()?->delivery_date, $request->user());

            return response()->json(['assigned' => $this->orders->assign($orders, $trip, $request->user()), 'trip_id' => $trip?->id]);
        });
    }

    /** POST /orders/send  {order_ids: [1,2]}  Push orders to the drivers' mobile app. */
    public function send(Request $request): JsonResponse
    {
        $data = $request->validate([
            'order_ids' => ['required', 'array', 'min:1'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
        ]);

        return response()->json(['sent' => $this->orders->send(Order::query()->findMany($data['order_ids']), $request->user())]);
    }

    /** GET /selling-rates?date= */
    public function sellingRates(Request $request): JsonResponse
    {
        $date = (string) ($request->validate(['date' => ['nullable', 'date_format:Y-m-d']])['date'] ?? today()->toDateString());

        return response()->json(['data' => collect(PoultryType::cases())->map(fn (PoultryType $type) => [
            'poultry_type' => $type->value,
            'unit' => $type->baseUnit()->value,
            'rate' => SellingRate::rateFor($type, $date),
        ])]);
    }

    /** POST /selling-rates  {rate_date, poultry_type, rate} */
    public function setSellingRate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'rate_date' => ['required', 'date_format:Y-m-d'],
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'rate' => ['required', 'numeric', 'gt:0', 'max:100000'],
        ]);

        $rate = $this->orders->setSellingRate(PoultryType::from($data['poultry_type']), $data['rate_date'], (float) $data['rate'], $request->user());

        return response()->json(['data' => [
            'poultry_type' => $rate->poultry_type->value,
            'rate_date' => $rate->rate_date,
            'rate' => (float) $rate->rate,
        ]], 201);
    }

    private function resource(Order $order): OrderResource
    {
        return new OrderResource($order->load('customer', 'items', 'trip.driver', 'trip.vehicle'));
    }
}
