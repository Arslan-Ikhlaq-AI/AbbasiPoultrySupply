<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Controllers\Controller;
use App\Http\Requests\EndTripRequest;
use App\Http\Requests\TripRequest;
use App\Http\Requests\UnloadRequest;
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
use App\Services\TripRouteService;
use App\Services\TripService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Trips. Here a "trip" is one driver's part: their vehicle, the day it was made and
 * the delivery date. Drivers sharing a vehicle on a delivery day are on the same trip
 * ("trip_number"); "shift" says who has it first.
 */
class TripController extends Controller
{
    use WorksWithDates;

    public function __construct(private readonly TripService $trips) {}

    /** GET /trips?date=  The trips delivering on a day. */
    public function index(Request $request): AnonymousResourceCollection
    {
        return TripResource::collection($this->trips->number(
            Trip::query()
                ->with('driver', 'vehicle')
                ->withCount('orders', 'pickups')
                ->where('trip_date', $this->dateFrom($request))
                ->orderBy('id')
                ->get(),
        ));
    }

    /** With driver_ids the first driver's part is "data"; "trips" has every driver's. */
    public function store(TripRequest $request): JsonResponse
    {
        $data = $request->validated();

        $made = $this->trips->number($this->trips->start(
            $data['trip_date'],
            $this->one(Vehicle::class, $data['vehicle_id']),
            array_map(fn (int $id) => $this->one(Driver::class, $id), $request->driverIds()),
            $data['note'] ?? null,
            $request->user(),
            $data['created_date'] ?? null,
        ));

        return (new TripResource($made->first()))
            ->additional(['trips' => TripResource::collection($made)->resolve($request)])
            ->response()
            ->setStatusCode(201);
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
                $trip->orders()->with('customer', 'items')->where('status', '!=', OrderStatus::Cancelled)->inRouteOrder()->get(),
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
            $data['trip_date'] ?? null,
            $data['created_date'] ?? null,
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

    /** PUT /trips/{trip}/route  {order_ids: [first stop, ...]}  Every order still to deliver, in the new order. */
    public function route(Request $request, Trip $trip, TripRouteService $routes): JsonResponse
    {
        $data = $request->validate([
            'order_ids' => ['required', 'array', 'min:1'],
            'order_ids.*' => ['integer', 'distinct'],
        ]);

        $routes->reorder($trip, array_map(intval(...), $data['order_ids']), $request->user());

        return $this->show($request, $trip);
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

    /** POST /trips/{trip}/unload  {items: [{poultry_type, quantity, unit}]}  Empty the vehicle at the warehouse. */
    public function unload(UnloadRequest $request, Trip $trip): JsonResponse
    {
        $result = $this->trips->unload($trip, $request->quantities(), $request->user());

        return response()->json(['returned' => (object) $result['returned'], 'lost' => (object) $result['lost']]);
    }

    /** POST /trips/{trip}/end  {items?: [...]}  Everything done: what is left goes back to the warehouse, the trip is off the driver's app. */
    public function end(EndTripRequest $request, Trip $trip): TripResource
    {
        return new TripResource($this->trips->end($trip, $request->user(), $request->quantities(), $request->takeBack()));
    }

    /** POST /trips/{trip}/reopen  Ended by mistake: back on the driver's app. */
    public function reopen(Request $request, Trip $trip): TripResource
    {
        return new TripResource($this->trips->reopen($trip, $request->user())->loadMissing('driver', 'vehicle'));
    }

    /** POST /trips/{trip}/send  Push this trip's pickups and orders to the driver's mobile app. */
    public function send(Request $request, Trip $trip): JsonResponse
    {
        $sent = $this->trips->send($trip, $request->user());

        return response()->json([
            'sent' => $sent['orders'],
            'sent_pickups' => $sent['pickups'],
            // Not sent: their purchase plan is not confirmed, or they have no rate.
            'waiting_pickups' => $sent['waiting'],
        ]);
    }
}
