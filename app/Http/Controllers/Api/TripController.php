<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Controllers\Controller;
use App\Http\Requests\TripRequest;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\TripResource;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\Vehicle;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\TripService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Driver and vehicle assignment. A "trip" is one driver with one vehicle on one day.
 * A vehicle may be shared in shifts; "shift" says who has it first.
 */
class TripController extends Controller
{
    use WorksWithDates;

    public function __construct(private readonly TripService $trips) {}

    /** GET /trips?date= */
    public function index(Request $request): AnonymousResourceCollection
    {
        return TripResource::collection(
            Trip::query()
                ->with('driver', 'vehicle')
                ->withCount('orders', 'pickups')
                ->where('trip_date', $this->dateFrom($request))
                ->orderBy('id')
                ->get(),
        );
    }

    public function store(TripRequest $request): JsonResponse
    {
        $data = $request->validated();

        $trip = $this->trips->create(
            $data['trip_date'],
            $this->one(Driver::class, $data['driver_id']),
            $this->one(Vehicle::class, $data['vehicle_id']),
            $data['note'] ?? null,
            $request->user(),
        );

        return (new TripResource($trip))->response()->setStatusCode(201);
    }

    /** The trip with everything on it. */
    public function show(Request $request, Trip $trip): JsonResponse
    {
        $trip->load('driver', 'vehicle');

        return response()->json(['data' => [
            ...(new TripResource($trip))->resolve($request),
            'pickups' => PickupResource::collection(
                $trip->pickups()->with('vendor')->where('status', '!=', PickupStatus::Cancelled)->get(),
            )->resolve($request),
            'orders' => OrderResource::collection(
                $trip->orders()->with('customer', 'items')->where('status', '!=', OrderStatus::Cancelled)->get(),
            )->resolve($request),
        ]]);
    }

    public function update(TripRequest $request, Trip $trip): TripResource
    {
        $data = $request->validated();

        return new TripResource($this->trips->update(
            $trip,
            $this->one(Driver::class, $data['driver_id']),
            $this->one(Vehicle::class, $data['vehicle_id']),
            $data['note'] ?? null,
            $request->user(),
        ));
    }

    public function destroy(Trip $trip): JsonResponse
    {
        $this->trips->delete($trip);

        return response()->json(null, 204);
    }

    /** POST /trips/{trip}/assign  {order_ids: [], pickup_ids: []} */
    public function assign(Request $request, Trip $trip, OrderService $orders, PurchasePlanService $plans): JsonResponse
    {
        $data = $request->validate([
            'order_ids' => ['nullable', 'array'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
            'pickup_ids' => ['nullable', 'array'],
            'pickup_ids.*' => ['integer', 'exists:purchase_plan_items,id'],
        ]);

        $trip->load('driver', 'vehicle');
        $assignedOrders = $orders->assign(Order::query()->findMany($data['order_ids'] ?? []), $trip, $request->user());
        $pickups = PurchasePlanItem::query()->with('plan')->findMany($data['pickup_ids'] ?? []);

        foreach ($pickups as $pickup) {
            $plans->assign($pickup, $trip);
        }

        return response()->json(['assigned_orders' => $assignedOrders, 'assigned_pickups' => $pickups->count()]);
    }

    /**
     * POST /trips/{trip}/handover  {move_open_work: true}
     * The vehicle goes on with the next driver on it, with what is left on it.
     */
    public function handover(Request $request, Trip $trip): JsonResponse
    {
        $data = $request->validate(['move_open_work' => ['sometimes', 'boolean']]);

        $result = $this->trips->handOver($trip, (bool) ($data['move_open_work'] ?? true), $request->user());

        return response()->json([
            'trip' => (new TripResource($result['to']))->resolve($request),
            'stock' => (object) $result['stock'],
            'moved_orders' => $result['orders'],
            'moved_pickups' => $result['pickups'],
        ]);
    }

    /** POST /trips/{trip}/send  Push this trip's orders to the driver's mobile app. */
    public function send(Request $request, Trip $trip, OrderService $orders): JsonResponse
    {
        $sent = $orders->send(
            $trip->orders()->whereIn('status', [OrderStatus::Pending, OrderStatus::Collected, OrderStatus::InTransit])->get(),
            $request->user(),
        );

        return response()->json(['sent' => $sent]);
    }
}
