<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Controllers\Controller;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\StockMovementResource;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\User;
use App\Services\DriverTaskService;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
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

        $pickup = $plans->collect($pickup, $request->quantity(), $request->user(), $request->validated('note'));

        return response()->json(['data' => (new PickupResource($pickup->load('vendor', 'trip.driver', 'trip.vehicle')))->resolve($request)]);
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

        return $this->order($request, $orders->deliver(
            $order,
            $request->quantities($order),
            $request->amountCollected(),
            $request->paymentMethod(),
            $request->user(),
            $request->validated('note'),
            $request->partial(),
        ));
    }

    /** POST /driver/orders/{order}/fail */
    public function fail(Request $request, Order $order, OrderService $orders): JsonResponse
    {
        $this->tasks->authorizeOrder($this->user($request), $order);
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        return $this->order($request, $orders->fail($order, $data['reason'], $request->user()));
    }

    /** POST /driver/returns: unsold stock brought back to the warehouse. */
    public function storeReturn(StockQuantityRequest $request, StockService $stock): JsonResponse
    {
        $trip = $this->tasks->tripFor($this->user($request), today()->toDateString());

        abort_if($trip === null, 403, 'You have no vehicle assigned today.');

        $movement = $stock->returnToWarehouse($request->poultryType(), $request->quantity(), $trip, $request->user(), $request->validated('note'));

        return response()->json(['data' => (new StockMovementResource($movement->load('trip.driver', 'trip.vehicle')))->resolve($request)], 201);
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
