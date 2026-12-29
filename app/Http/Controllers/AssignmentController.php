<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\StockMovementType;
use App\Http\Controllers\Concerns\GivesWork;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\EndTripRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Requests\TripRequest;
use App\Http\Requests\UnloadRequest;
use App\Http\Resources\DriverResource;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\TripResource;
use App\Http\Resources\VehicleResource;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\Vehicle;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use App\Services\TripRouteService;
use App\Services\TripService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The trips of a (delivery) day: make a trip with its vehicle, drivers and two
 * dates, then give each driver their pickups and deliveries. Work given to a
 * driver is on their phone at once.
 */
class AssignmentController extends Controller
{
    use GivesWork;
    use WorksWithDates;

    public function index(Request $request, StockService $stock, TripService $service): Response
    {
        $date = $this->dateFrom($request);

        $trips = $service->number(Trip::query()->with('driver', 'vehicle')->where('trip_date', $date)->orderBy('id')->get());

        $orders = Order::query()
            ->with('customer', 'items')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->inRouteOrder()
            ->get();

        $pickups = PurchasePlanItem::query()
            ->with('vendor', 'plan:id,plan_date')
            // The day's plan, and what a trip already collected before its delivery day.
            ->where(fn ($q) => $q
                ->whereHas('plan', fn ($plan) => $plan->where('plan_date', $date))
                ->orWhereIn('trip_id', $trips->modelKeys()))
            ->where('status', '!=', PickupStatus::Cancelled)
            ->orderBy('id')
            ->get();

        // Stock loaded from the warehouse onto each driver's vehicle.
        $loads = StockMovement::query()
            ->whereIn('trip_id', $trips->modelKeys())
            ->where('type', StockMovementType::Loaded)
            ->orderBy('id')
            ->get()
            ->groupBy('trip_id');

        $left = $stock->unsettledTripStock($date)->groupBy('trip_id');

        // No trip yet: offer the drivers and vehicles of the last working day in one press.
        $last = $trips->isEmpty() ? $service->lastDay($date) : null;

        return Inertia::render('assignments/index', [
            ...$this->dateNav($date),
            'repeat' => $last === null ? null : [
                'date' => $last['date'],
                'drivers' => $last['trips']->map(fn (Trip $trip) => $trip->label())->values(),
            ],
            'warehouse' => collect($stock->balances())->map(fn (array $b) => $b['warehouse']),
            'trips' => $trips->map(fn (Trip $trip) => [
                ...(new TripResource($trip))->resolve($request),
                'loads' => ($loads[$trip->id] ?? collect())->map(fn (StockMovement $m) => [
                    'id' => $m->id,
                    'poultry_type' => $m->poultry_type->value,
                    'quantity' => (float) $m->quantity,
                    'note' => $m->reason,
                ])->values(),
                // Still on the vehicle, per type.
                'left' => ($left[$trip->id] ?? collect())->values(),
                'orders' => OrderResource::collection($orders->where('trip_id', $trip->id)->values())->resolve($request),
                'pickups' => PickupResource::collection($pickups->where('trip_id', $trip->id)->values())->resolve($request),
            ])->values(),
            // Made on this day for a later delivery day: their vendors can be collected already.
            'laterTrips' => TripResource::collection($service->number(
                Trip::query()->with('driver', 'vehicle')->where('created_date', $date)->where('trip_date', '>', $date)->orderBy('trip_date')->orderBy('id')->get(),
            ))->resolve($request),
            'unassignedOrders' => OrderResource::collection(
                $orders->whereNull('trip_id')->filter(fn (Order $o) => $o->status->isOpen())
                    // No stop number yet: as on the usual route.
                    ->sortBy(fn (Order $o) => [$o->customer->route_position ?? Customer::OFF_ROUTE, $o->customer->name, $o->id])
                    ->values(),
            )->resolve($request),
            'unassignedPickups' => PickupResource::collection(
                $pickups->whereNull('trip_id')->where('status', PickupStatus::Pending)->values(),
            )->resolve($request),
            'drivers' => DriverResource::collection(Driver::query()->active()->orderBy('name')->get())->resolve($request),
            'vehicles' => VehicleResource::collection(Vehicle::query()->active()->orderBy('plate_number')->get())->resolve($request),
        ]);
    }

    public function store(TripRequest $request, TripService $trips): RedirectResponse
    {
        $data = $request->validated();

        $made = $trips->start(
            $data['trip_date'],
            $this->one(Vehicle::class, $data['vehicle_id']),
            array_map(fn (int $id) => $this->one(Driver::class, $id), $request->driverIds()),
            $data['note'] ?? null,
            $request->user(),
            $data['created_date'] ?? null,
        );

        $this->toast(__(':name will drive :plate_number.', [
            'name' => $made->map(fn (Trip $trip) => $trip->driver->name)->implode(', '),
            'plate_number' => $made->first()?->vehicle->plate_number,
        ]));

        $page = route('assignments.index', ['date' => $data['trip_date']]);

        // Trips are made from the dashboard as well; the trips page shows the new trip's own day.
        return url()->previousPath() === '/assignments' ? redirect($page) : back(fallback: $page);
    }

    /** Same drivers on the same vehicles as on the last working day. */
    public function repeat(Request $request, TripService $trips): RedirectResponse
    {
        $data = $request->validate(['trip_date' => ['required', 'date_format:Y-m-d']]);

        $count = $trips->repeatLastDay($data['trip_date'], $request->user());

        $this->toast($count === 1 ? __('1 driver added for the day.') : __(':count drivers added for the day.', ['count' => $count]));

        return back(fallback: route('assignments.index', ['date' => $data['trip_date']]));
    }

    public function update(TripRequest $request, Trip $trip, TripService $trips): RedirectResponse
    {
        $data = $request->validated();

        $trips->update(
            $trip,
            $this->one(Driver::class, $data['driver_id']),
            $this->one(Vehicle::class, $data['vehicle_id']),
            $data['note'] ?? null,
            $request->user(),
            $data['trip_date'] ?? null,
            $data['created_date'] ?? null,
        );

        $this->toast(__('Trip updated.'));

        return to_route('assignments.index', ['date' => $trip->refresh()->trip_date]);
    }

    public function destroy(Trip $trip, TripService $trips): RedirectResponse
    {
        $date = $trip->trip_date;
        $trips->delete($trip);

        $this->toast(__('Assignment removed.'));

        return back(fallback: route('assignments.index', ['date' => $date]));
    }

    /** Give orders and pickups to this driver in one go. */
    public function assign(Request $request, Trip $trip, OrderService $orders, PurchasePlanService $plans): RedirectResponse
    {
        $data = $request->validate([
            'order_ids' => ['nullable', 'array'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
            'pickup_ids' => ['nullable', 'array'],
            'pickup_ids.*' => ['integer', 'exists:purchase_plan_items,id'],
        ]);

        $trip->load('driver', 'vehicle');
        $count = $orders->assign(Order::query()->findMany($data['order_ids'] ?? []), $trip, $request->user());

        foreach (PurchasePlanItem::query()->with('plan')->findMany($data['pickup_ids'] ?? []) as $pickup) {
            $plans->assign($pickup, $trip);
            $count++;
        }

        $this->toast(__(':count task(s) given to :name.', ['count' => $count, 'name' => $trip->driver->name]));

        return back();
    }

    /**
     * Give the day's orders and pickups to a trip, or to a driver. A driver who
     * has no trip for the day gets one first (with the vehicle chosen for it).
     */
    public function give(Request $request, OrderService $orders, PurchasePlanService $plans): RedirectResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'order_ids' => ['required_without:pickup_ids', 'array'],
            'order_ids.*' => ['integer', 'exists:orders,id'],
            'pickup_ids' => ['nullable', 'array'],
            'pickup_ids.*' => ['integer', 'exists:purchase_plan_items,id'],
            ...$this->targetRules(),
            'driver_id' => ['required_without:trip_id', 'nullable', 'integer', 'exists:drivers,id'],
        ]);

        [$trip, $count] = DB::transaction(function () use ($data, $request, $orders, $plans): array {
            $trip = $this->targetTrip($data, $data['date'], $request->user(), delivering: ($data['order_ids'] ?? []) !== []);
            abort_if($trip === null, 422);

            $count = $orders->assign(Order::query()->findMany($data['order_ids'] ?? []), $trip, $request->user());

            foreach (PurchasePlanItem::query()->with('plan')->findMany($data['pickup_ids'] ?? []) as $pickup) {
                $plans->assign($pickup, $trip);
                $count++;
            }

            return [$trip, $count];
        });

        $this->toast(__(':count task(s) given to :name.', ['count' => $count, 'name' => $trip->driver->name]));

        return back();
    }

    /**
     * The vehicle changes driver: what is left on it, and (by default) the
     * deliveries and pickups still to do, go to the next driver on it.
     */
    public function handover(Request $request, Trip $trip, TripService $trips): RedirectResponse
    {
        $data = $request->validate(['move_open_work' => ['sometimes', 'boolean']]);

        $result = $trips->handOver($trip, (bool) ($data['move_open_work'] ?? true), $request->user());

        $this->toast(__(':plate_number handed to :name.', ['plate_number' => $trip->vehicle->plate_number, 'name' => $result['to']->driver->name]));

        return back();
    }

    /** The vehicle is emptied at the warehouse, so the trip can end. */
    public function emptyVehicle(UnloadRequest $request, Trip $trip, TripService $trips): RedirectResponse
    {
        $trips->unload($trip, $request->quantities(), $request->user());

        $this->toast(__('Unloaded in the warehouse. The trip can be ended now.'));

        return back();
    }

    /** Everything is done: what is left goes back to the warehouse and the trip leaves the driver's app. */
    public function end(EndTripRequest $request, Trip $trip, TripService $trips): RedirectResponse
    {
        $trips->end($trip, $request->user(), $request->quantities(), $request->takeBack());

        $this->toast(__('Trip ended. It is no longer on the app of :name.', ['name' => $trip->driver->name]));

        return back();
    }

    /** "Close the day": every trip of the day that has nothing left to do ends at once. */
    public function endFinished(Request $request, TripService $trips): RedirectResponse
    {
        $data = $request->validate(['trip_date' => ['required', 'date_format:Y-m-d']]);

        $count = $trips->endFinished($data['trip_date'], $request->user());

        $this->toast(match ($count) {
            0 => __('No trip is ready to end. Finish or take back the open work first.'),
            1 => __('1 trip ended. What was left is back in the warehouse.'),
            default => __(':count trips ended. What was left is back in the warehouse.', ['count' => $count]),
        });

        return back(fallback: route('assignments.index', ['date' => $data['trip_date']]));
    }

    /** Ended by mistake, or there is more to do. */
    public function reopen(Request $request, Trip $trip, TripService $trips): RedirectResponse
    {
        $trips->reopen($trip, $request->user());

        $this->toast(__('Trip reopened. :name can see it again.', ['name' => $trip->loadMissing('driver')->driver->name]));

        return back();
    }

    /** Change the order this trip's deliveries are made in. The usual route stays as it is. */
    public function route(Request $request, Trip $trip, TripRouteService $routes): RedirectResponse
    {
        $data = $request->validate([
            'order_ids' => ['required', 'array', 'min:1'],
            'order_ids.*' => ['integer', 'distinct'],
        ]);

        $routes->reorder($trip, array_map(intval(...), $data['order_ids']), $request->user());

        $this->toast(__('Route saved for this trip. :name will deliver in this order.', ['name' => $trip->driver->name]));

        return back();
    }

    /** Put birds from the warehouse on this driver's vehicle. */
    public function load(StockQuantityRequest $request, Trip $trip, StockService $stock): RedirectResponse
    {
        $type = $request->poultryType();
        $stock->load($type, $request->quantity(), $trip, $request->user(), $request->validated('note'));

        $this->toast(__(':quantity of :type loaded from the warehouse.', ['quantity' => $type->format($request->quantity()), 'type' => __($type->label())]));

        return back();
    }

    /** Take back a warehouse load entered by mistake. */
    public function unload(Request $request, Trip $trip, StockMovement $movement, StockService $stock): RedirectResponse
    {
        abort_unless($movement->trip_id === $trip->id, 404);

        $stock->unload($movement, $request->user());

        $this->toast(__('Load taken back to the warehouse.'));

        return back();
    }
}
