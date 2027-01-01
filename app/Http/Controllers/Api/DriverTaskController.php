<?php

namespace App\Http\Controllers\Api;

use App\Enums\PaymentMethod;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Controllers\Controller;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\DriverOrderRequest;
use App\Http\Requests\EndTripRequest;
use App\Http\Requests\GuaranteeRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Requests\UnloadRequest;
use App\Http\Requests\WeighedStockRequest;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\StockMovementResource;
use App\Http\Resources\TripResource;
use App\Http\Resources\TripTransferResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use App\Services\DriverSaleService;
use App\Services\DriverTaskService;
use App\Services\GuaranteeService;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use App\Services\TripService;
use App\Services\TripTransferService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Everything the driver's mobile app needs: today's tasks, and the updates
 * the driver sends back (collected, on the way, delivered, failed, returned).
 */
class DriverTaskController extends Controller
{
    use WorksWithDates;

    public function __construct(private readonly DriverTaskService $tasks) {}

    /** GET /driver/tasks?date=2026-12-03 */
    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->tasks->tasks($this->user($request), $this->dateFrom($request))]);
    }

    /** POST /driver/pickups/{pickup}/collect */
    public function collect(StockQuantityRequest $request, PurchasePlanItem $pickup, PurchasePlanService $plans): JsonResponse
    {
        $this->tasks->authorizePickup($this->user($request), $pickup);

        $pickup = $plans->collect($pickup, $request->quantity(), $request->user(), $request->validated('note'), $request->onGuarantee());

        return response()->json(['data' => (new PickupResource($pickup->load('vendor', 'trip.driver', 'trip.vehicle')))->resolve($request)]);
    }

    /** POST /driver/pickups/{pickup}/guarantee: what was delivered, kept in the warehouse, died and went back. */
    public function finishGuarantee(GuaranteeRequest $request, PurchasePlanItem $pickup, GuaranteeService $guarantee): JsonResponse
    {
        $this->tasks->authorizeGuarantee($this->user($request), $pickup);

        $pickup = $guarantee->finish($pickup, $request->died(), $request->givenBack(), $request->user(), $request->warehouse(), $request->delivered());

        return response()->json(['data' => (new PickupResource($pickup->load('vendor', 'trip.driver', 'trip.vehicle')))->resolve($request)]);
    }

    /** GET /driver/trips/{trip}/customers: the regular customers and the day's rates, for a new order on the way. */
    public function customers(Request $request, Trip $trip, DriverSaleService $sales): JsonResponse
    {
        $this->tasks->authorizeSale($this->user($request), $trip);

        return response()->json(['data' => $sales->options($trip)]);
    }

    /**
     * POST /driver/orders: sold and handed over on the way, to a regular
     * customer (customer_id) or somebody new (customer: name, phone).
     */
    public function store(DriverOrderRequest $request, DriverSaleService $sales): JsonResponse
    {
        $trip = Trip::query()->findOrFail($request->integer('trip_id'));
        $this->tasks->authorizeSale($this->user($request), $trip);

        $order = $sales->sell(
            $trip,
            (string) $request->validated('client_ref'),
            fn (): Customer => $request->validated('customer_id') !== null
                ? Customer::query()->findOrFail((int) $request->validated('customer_id'))
                : $sales->randomCustomer((string) $request->validated('customer.name'), (string) $request->validated('customer.phone')),
            $request->items(),
            (float) $request->validated('amount_collected'),
            PaymentMethod::tryFrom((string) $request->validated('method')) ?? PaymentMethod::Cash,
            $request->validated('bill_amount') === null ? null : (float) $request->validated('bill_amount'),
            $request->validated('note'),
            $request->user(),
        );

        return $this->order($request, $order)->setStatusCode(201);
    }

    /** PUT /driver/orders/{order}: the customer wants more, less or another type. */
    public function update(DriverOrderRequest $request, Order $order, DriverSaleService $sales): JsonResponse
    {
        $this->tasks->authorizeChange($this->user($request), $order);

        return $this->order($request, $sales->change($order, $request->items(), $request->user()));
    }

    /** POST /driver/orders/{order}/start */
    public function start(Request $request, Order $order, OrderService $orders): JsonResponse
    {
        $this->tasks->authorizeOrder($this->user($request), $order);

        return $this->order($request, $orders->start($order, $request->user()));
    }

    /** POST /driver/orders/{order}/deliver */
    public function deliver(DeliverOrderRequest $request, Order $order, OrderService $orders): JsonResponse
    {
        $this->tasks->authorizeOrder($this->user($request), $order);

        $quantities = $request->quantities($order);
        $this->tasks->assertInVehicle($order, $quantities, $request->losses($order));

        return $this->order($request, $orders->deliver(
            $order,
            $quantities,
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

    /** POST /driver/orders/{order}/fail */
    public function fail(Request $request, Order $order, OrderService $orders): JsonResponse
    {
        $this->tasks->authorizeOrder($this->user($request), $order);
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        return $this->order($request, $orders->fail($order, $data['reason'], $request->user()));
    }

    /** POST /driver/transfers/{transfer}/receive: I took these birds over from the other vehicle. */
    public function receiveTransfer(WeighedStockRequest $request, TripTransfer $transfer, TripTransferService $transfers): JsonResponse
    {
        $this->tasks->authorizeTransfer($this->user($request), $transfer);
        abort_unless($request->poultryType() === $transfer->poultry_type, 422, 'Another type was planned.');

        $transfer = $transfers->receive($transfer, $request->quantity(), $request->user());

        return response()->json(['data' => (new TripTransferResource($transfer->load('order.customer', 'order.items')))->resolve($request)]);
    }

    /** POST /driver/returns: unsold stock brought back to the warehouse. */
    public function storeReturn(WeighedStockRequest $request, StockService $stock): JsonResponse
    {
        $trip = $this->tasks->returnTrip($this->user($request), $request->integer('trip_id') ?: null);

        abort_if($trip === null, 403, 'You have no vehicle assigned today.');

        $stock->assertOnVehicle($trip, $request->poultryType(), $request->quantity());

        $movement = $stock->returnToWarehouse($request->poultryType(), $request->quantity(), $trip, $request->user(), $request->validated('note'));

        return response()->json(['data' => (new StockMovementResource($movement->load('trip.driver', 'trip.vehicle')))->resolve($request)], 201);
    }

    /** POST /driver/trips/{trip}/unload: the vehicle is emptied in the warehouse, then the trip can end. */
    public function unload(UnloadRequest $request, Trip $trip, TripService $trips): JsonResponse
    {
        $this->tasks->authorizeTrip($this->user($request), $trip);

        $result = $trips->unload($trip, $request->quantities(), $request->user());

        return response()->json(['data' => ['returned' => (object) $result['returned'], 'lost' => (object) $result['lost']]]);
    }

    /**
     * POST /driver/trips/{trip}/end  {items?: [{poultry_type, quantity, unit}]}
     * Everything is done: what is left goes back to the warehouse (items = what
     * really came off) and the trip leaves the app. One step; "unload" first is optional.
     */
    public function endTrip(EndTripRequest $request, Trip $trip, TripService $trips): JsonResponse
    {
        $this->tasks->authorizeTrip($this->user($request), $trip);

        return response()->json(['data' => (new TripResource($trips->end($trip, $request->user(), $request->quantities())))->resolve($request)]);
    }

    private function order(Request $request, Order $order): JsonResponse
    {
        return response()->json(['data' => (new OrderResource($order->load('customer', 'items', 'trip.driver', 'trip.vehicle')))->resolve($request)]);
    }

    private function user(Request $request): User
    {
        /** @var User */
        return $request->user();
    }
}
