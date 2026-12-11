<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\StockMovementType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Requests\TripRequest;
use App\Http\Resources\DriverResource;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\TripResource;
use App\Http\Resources\VehicleResource;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\Vehicle;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use App\Services\TripService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Driver and vehicle assignment for a day: pair a driver with a vehicle,
 * then give that pair its pickups and deliveries.
 */
class AssignmentController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, StockService $stock): Response
    {
        $date = $this->dateFrom($request);

        $trips = Trip::query()->with('driver', 'vehicle')->where('trip_date', $date)->orderBy('id')->get();

        $orders = Order::query()
            ->with('customer', 'items')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderBy('id')
            ->get();

        $pickups = PurchasePlanItem::query()
            ->with('vendor')
            ->whereHas('plan', fn ($q) => $q->where('plan_date', $date))
            ->where('status', '!=', PickupStatus::Cancelled)
            ->orderBy('id')
            ->get();

        // A trip is one vehicle for the day with all its drivers: number them in the order they were made.
        $numbers = $trips->pluck('vehicle_id')->unique()->values()->flip()->map(fn (int $i) => $i + 1);

        // Stock loaded from the warehouse onto each driver's vehicle.
        $loads = StockMovement::query()
            ->whereIn('trip_id', $trips->modelKeys())
            ->where('type', StockMovementType::Loaded)
            ->orderBy('id')
            ->get()
            ->groupBy('trip_id');

        return Inertia::render('assignments/index', [
            ...$this->dateNav($date),
            'warehouse' => collect($stock->balances())->map(fn (array $b) => $b['warehouse']),
            'trips' => $trips->map(fn (Trip $trip) => [
                ...(new TripResource($trip))->resolve($request),
                'trip_number' => $numbers[$trip->vehicle_id],
                'loads' => ($loads[$trip->id] ?? collect())->map(fn (StockMovement $m) => [
                    'id' => $m->id,
                    'poultry_type' => $m->poultry_type->value,
                    'quantity' => (float) $m->quantity,
                    'note' => $m->reason,
                ])->values(),
                'orders' => OrderResource::collection($orders->where('trip_id', $trip->id)->values())->resolve($request),
                'pickups' => PickupResource::collection($pickups->where('trip_id', $trip->id)->values())->resolve($request),
            ])->values(),
            'unassignedOrders' => OrderResource::collection(
                $orders->whereNull('trip_id')->filter(fn (Order $o) => $o->status->isOpen())->values(),
            )->resolve($request),
            'unassignedPickups' => PickupResource::collection(
                $pickups->whereNull('trip_id')->where('status', PickupStatus::Pending)->values(),
            )->resolve($request),
            'drivers' => DriverResource::collection(Driver::query()->active()->orderBy('name')->get())->resolve($request),
            'vehicles' => VehicleResource::collection(Vehicle::query()->active()->orderBy('name')->get())->resolve($request),
        ]);
    }

    public function store(TripRequest $request, TripService $trips): RedirectResponse
    {
        $data = $request->validated();

        $trip = $trips->create(
            $data['trip_date'],
            $this->one(Driver::class, $data['driver_id']),
            $this->one(Vehicle::class, $data['vehicle_id']),
            $data['note'] ?? null,
            $request->user(),
        );

        $this->toast(__(':name will drive :plate_number.', ['name' => $trip->driver->name, 'plate_number' => $trip->vehicle->plate_number]));

        // Drivers are added from the dashboard as well as from the assignments page.
        return back(fallback: route('assignments.index', ['date' => $trip->trip_date]));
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
        );

        $this->toast(__('Assignment updated.'));

        return to_route('assignments.index', ['date' => $trip->trip_date]);
    }

    public function destroy(Trip $trip, TripService $trips): RedirectResponse
    {
        $date = $trip->trip_date;
        $trips->delete($trip);

        $this->toast(__('Assignment removed.'));

        return back(fallback: route('assignments.index', ['date' => $date]));
    }

    /**
     * Give orders and pickups to this driver in one go, and optionally send
     * the orders to the mobile app straight away.
     */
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

    /** Send everything on this trip to the driver's mobile app. */
    public function send(Request $request, Trip $trip, OrderService $orders): RedirectResponse
    {
        $count = $orders->send(
            $trip->orders()->whereIn('status', [OrderStatus::Pending, OrderStatus::Collected, OrderStatus::InTransit])->get(),
            $request->user(),
        );

        $this->toast($count > 0 ? __(':count order(s) sent to :name.', ['count' => $count, 'name' => $trip->driver->name]) : __('There are no confirmed orders to send for this driver.'), $count > 0 ? 'success' : 'info');

        return back();
    }
}
