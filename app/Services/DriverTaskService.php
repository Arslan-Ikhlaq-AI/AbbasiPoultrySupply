<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\TransferStatus;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\TripResource;
use App\Http\Resources\TripTransferResource;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * What a driver sees and may touch: only their own trip, and only the
 * pickups and orders the office has sent to them.
 */
class DriverTaskService
{
    public function __construct(
        private readonly TripRouteService $routes,
        private readonly VehicleStockService $vehicleStock,
        private readonly StockService $stock,
        private readonly OrderCoverService $covers,
    ) {}

    /**
     * The trips on the driver's app on a day: the one that delivers that day, and
     * any later one with vendors to collect from already (see pickupsFor). An
     * ended trip is never shown again, whatever its dates.
     *
     * @return Collection<int, Trip>
     */
    public function tripsFor(User $user, string $date): Collection
    {
        $driver = $user->driver;

        if ($driver === null) {
            return new Collection;
        }

        return Trip::query()
            ->with('driver', 'vehicle')
            ->where('driver_id', $driver->id)
            ->whereNull('ended_at')
            ->where(fn ($q) => $q
                ->where('trip_date', $date)
                ->orWhere(fn ($made) => $made
                    ->whereHas('pickups', fn ($p) => $this->onPhone($p))
                    ->where('created_date', $date))
                ->orWhereHas('pickups', fn ($p) => $this->onPhone($p->whereHas('plan', fn ($plan) => $plan->where('plan_date', $date)))))
            ->orderBy('trip_date')
            ->get();
    }

    /**
     * The trip a driver brings stock back from: the one they chose, or their first
     * one today. Null when it is not on their app.
     */
    public function returnTrip(User $user, ?int $tripId = null): ?Trip
    {
        $trips = $this->tripsFor($user, today()->toDateString());
        $trip = $tripId === null ? $trips->first() : $trips->find($tripId);

        if ($trip !== null) {
            $this->takeVehicle($trip, $user);
        }

        return $trip;
    }

    /**
     * The driver's task list for a day, ready for the mobile app.
     *
     * "trips" has every trip still open, the earliest first. The first one is
     * repeated beside it for app versions that only know one trip.
     *
     * @return array<string, mixed>
     */
    public function tasks(User $user, string $date): array
    {
        $trips = $this->tripsFor($user, $date);
        $work = $trips->map(fn (Trip $trip) => $this->tripTasks($trip, $date))->values()->all();

        return [
            'date' => $date,
            ...($work[0] ?? ['trip' => null, 'pickups' => [], 'deliveries' => [], 'vehicle_stock' => null, 'summary' => null]),
            'trips' => $work,
            // Nothing left because the day's trip was ended, not because there never was one.
            'trip_ended' => $trips->isEmpty() && $user->driver !== null && Trip::query()
                ->where('driver_id', $user->driver->id)
                ->whereNotNull('ended_at')
                ->where(fn ($q) => $q->where('trip_date', $date)->orWhereDate('ended_at', $date))
                ->exists(),
        ];
    }

    /**
     * @param  Builder<PurchasePlanItem>  $pickups
     * @return Builder<PurchasePlanItem>
     */
    private function onPhone(Builder $pickups): Builder
    {
        return $pickups->whereNotNull('sent_at')->where('status', '!=', PickupStatus::Cancelled);
    }

    /**
     * Vendors show on the day the trip was made and on its delivery day. On a day
     * in between only those planned (settling) for that very day.
     *
     * @return Collection<int, PurchasePlanItem>
     */
    private function pickupsFor(Trip $trip, string $date): Collection
    {
        return $this->onPhone(PurchasePlanItem::query())
            ->with('vendor')
            ->where('trip_id', $trip->id)
            ->when(
                $date !== $trip->created_date && $date !== $trip->trip_date,
                fn ($q) => $q->whereHas('plan', fn ($plan) => $plan->where('plan_date', $date)),
            )
            ->orderBy('id')
            ->get();
    }

    /**
     * One trip with what was sent to the driver for it.
     *
     * @return array<string, mixed>
     */
    private function tripTasks(Trip $trip, string $date): array
    {
        $pickups = $this->pickupsFor($trip, $date);

        $sent = Order::query()
            ->with('customer', 'items')
            ->where('trip_id', $trip->id)
            ->whereNotNull('sent_at')
            ->where('status', '!=', OrderStatus::Cancelled)
            ->inRouteOrder()
            ->get();

        // Customers show on the delivery day only; before it the driver just knows how many wait.
        $delivering = $date === $trip->trip_date;
        $orders = $delivering ? $sent : $sent->take(0);

        $this->covers->describe($orders);
        $transfers = $delivering ? $this->transfersFor($trip) : new Collection;
        $toMove = $transfers->filter(fn (TripTransfer $t) => $t->isPending());

        $next = $this->routes->nextStop($trip);
        $nextDriver = $trip->shiftCount() > 1 ? $trip->nextShift()?->driver->name : null;

        return [
            'trip' => (new TripResource($trip))->resolve(),
            // Step 1: collect from these vendors.
            'pickups' => PickupResource::collection($pickups)->resolve(),
            // Step 2: deliver to these customers, in this order.
            'deliveries' => $orders->values()->map(fn (Order $order, int $i) => [
                ...(new OrderResource($order))->resolve(),
                // Numbered as the driver sees them: an order not sent yet leaves no gap.
                'stop_number' => $i + 1,
                // Still to do, but an earlier stop comes first.
                'locked' => $order->status->isOpen() && $order->id !== $next?->id,
            ])->all(),
            // Birds to take from another vehicle on the road, or to give to one ("from" and "to" say which).
            'transfers' => TripTransferResource::collection($transfers)->resolve(),
            // Before the delivery day: when the deliveries show, and how many there are so far.
            'deliveries_later' => $delivering ? null : ['date' => $trip->trip_date, 'count' => $sent->count()],
            // What is on the vehicle now, and what was left after every order.
            'vehicle_stock' => $this->vehicleStock->forTrip($trip, $pickups, $orders),
            // Who has the vehicle after this driver today: what is left stays on it for them.
            'next_driver' => $nextDriver,
            // To go through before ending the trip: everything taken on guarantee on this vehicle
            // today, also by the drivers before. Empty while another driver still takes over.
            'guarantees' => $delivering && $nextDriver === null
                ? PickupResource::collection($this->guaranteesFor($trip))->resolve()
                : [],
            'summary' => [
                'pickups_total' => $pickups->count(),
                'pickups_done' => $pickups->where('status', PickupStatus::Collected)->count(),
                'deliveries_total' => $orders->count(),
                'deliveries_done' => $orders->filter(fn (Order $o) => ! $o->status->isOpen())->count(),
                // Another driver still has to take birds from this vehicle: the trip cannot end yet.
                'transfers_to_give' => $toMove->where('from_trip_id', $trip->id)->count(),
                'cash_collected' => round((float) $orders->sum('paid_amount'), 2),
            ],
        ];
    }

    /** @return Collection<int, TripTransfer> */
    private function transfersFor(Trip $trip): Collection
    {
        return TripTransfer::query()
            ->with('from.driver', 'from.vehicle', 'to.driver', 'to.vehicle', 'order.customer', 'order.items')
            ->where(fn ($q) => $q->where('from_trip_id', $trip->id)->orWhere('to_trip_id', $trip->id))
            ->where('status', '!=', TransferStatus::Cancelled)
            ->orderBy('id')
            ->get();
    }

    /**
     * Only the driver who takes the birds says how much they got; the office may too.
     *
     * @throws AuthorizationException
     * @throws BusinessRuleException
     */
    public function authorizeTransfer(User $user, TripTransfer $transfer): void
    {
        if ($user->driver !== null && $transfer->to->driver_id === $user->driver->id) {
            $this->assertRunning($transfer->to);
            $this->assertDeliveryDay($transfer->to);

            return;
        }

        if (! $user->allowed('operations')) {
            throw new AuthorizationException('These birds are not for your vehicle.');
        }
    }

    /** @return Collection<int, PurchasePlanItem> */
    private function guaranteesFor(Trip $trip): Collection
    {
        return PurchasePlanItem::query()
            ->with('vendor', 'trip.driver', 'trip.vehicle')
            ->whereIn('trip_id', [$trip->id, ...$trip->sameVehicle()->pluck('id')])
            ->where('on_guarantee', true)
            ->where('status', PickupStatus::Collected)
            ->orderBy('id')
            ->get();
    }

    /**
     * A guarantee is finished by the driver who collected it, or by one who had
     * the same vehicle that day: the birds are with them now.
     *
     * @throws AuthorizationException
     */
    public function authorizeGuarantee(User $user, PurchasePlanItem $pickup): void
    {
        $mine = $user->driver === null || $pickup->trip === null || $pickup->trip->driver_id === $user->driver->id
            ? null
            : $pickup->trip->sameVehicle()->where('driver_id', $user->driver->id)->first();

        if ($mine === null || $user->allowed('operations')) {
            $this->authorizePickup($user, $pickup);

            return;
        }

        $this->assertRunning($mine);
        $this->takeVehicle($mine, $user);
    }

    /**
     * @throws AuthorizationException
     */
    public function authorizePickup(User $user, PurchasePlanItem $pickup): void
    {
        if ($user->allowed('operations')) {
            return;
        }

        $mine = $pickup->trip_id !== null
            && $pickup->trip?->driver_id === $user->driver?->id
            && $pickup->isSent();

        if (! $mine) {
            throw new AuthorizationException('This pickup is not on your list.');
        }

        $this->assertRunning($pickup->trip);
        $this->takeVehicle($pickup->trip, $user);
    }

    /**
     * The order is on this driver's list and it is its turn on the route. The
     * office may record any delivery, in any order.
     *
     * @throws AuthorizationException
     * @throws BusinessRuleException
     */
    public function authorizeOrder(User $user, Order $order): void
    {
        $mine = $user->driver !== null
            && $order->trip?->driver_id === $user->driver->id
            && $order->sent_at !== null;

        if ($mine) {
            $this->assertRunning($order->trip);
            $this->assertDeliveryDay($order->trip);
            $this->routes->assertTurn($order);
            $this->takeVehicle($order->trip, $user);

            return;
        }

        if (! $user->allowed('operations')) {
            throw new AuthorizationException('This delivery is not on your list.');
        }
    }

    /**
     * A driver cannot hand over more than is on the vehicle. The message is put
     * on the line it is about, so the form stays open and shows it there.
     *
     * The office is not held to this: it may write down a delivery first and
     * correct the stock afterwards.
     *
     * @param  array<int, float>  $quantities  order item id => delivered quantity (kg / pieces). Missing = everything ordered.
     * @param  array<int, float>  $losses  order item id => weight loss typed by hand (kg / pieces): it was on the vehicle too
     *
     * @throws ValidationException
     */
    public function assertInVehicle(Order $order, array $quantities, array $losses = []): void
    {
        // Already finished: OrderService::deliver says so.
        if ($order->trip === null || ! $order->status->isOpen()) {
            return;
        }

        $errors = [];
        $left = [];

        foreach ($order->items->values() as $i => $item) {
            $type = $item->poultry_type;
            $left[$type->value] ??= max(0, $this->stock->tripBalance($order->trip, $type));
            $given = (float) ($quantities[$item->id] ?? $item->quantity);

            // A few grams of rounding between maund and kg are fine.
            if (round($given - $left[$type->value], 2) > 0.02) {
                $errors["items.{$i}.delivered_quantity"] = $left[$type->value] < 0.01
                    ? __('There is no :type left in the vehicle.', ['type' => __($type->label())])
                    : __('Only :left of :type is left in the vehicle. You cannot deliver :given.', [
                        'left' => $item->describe($left[$type->value]),
                        'type' => __($type->label()),
                        'given' => $item->describe($given),
                    ]);
            }

            // Two lines of one type share what is on the vehicle.
            $left[$type->value] = max(0, round($left[$type->value] - $given, 2));
            $lost = $losses[$item->id] ?? 0.0;

            if (round($lost - $left[$type->value], 2) > 0.02) {
                $errors["items.{$i}.lost_weight"] = __('Only :left is left after this delivery. The loss cannot be more.', [
                    'left' => $item->describe($left[$type->value]),
                ]);
            }

            $left[$type->value] = max(0, round($left[$type->value] - $lost, 2));
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    /**
     * Drivers may only finish (unload, end) their own trip, and not before its
     * delivery day; the office any trip.
     *
     * @throws AuthorizationException
     * @throws BusinessRuleException
     */
    public function authorizeTrip(User $user, Trip $trip): void
    {
        $mine = $user->driver !== null && $trip->driver_id === $user->driver->id;

        if ($user->allowed('operations')) {
            return;
        }

        if (! $mine) {
            throw new AuthorizationException('This trip is not yours.');
        }

        $this->assertDeliveryDay($trip);
        $this->takeVehicle($trip, $user);
    }

    /**
     * Selling on the way: on a running trip of their own, on its delivery day.
     *
     * @throws AuthorizationException
     * @throws BusinessRuleException
     */
    public function authorizeSale(User $user, Trip $trip): void
    {
        $this->assertRunning($trip);
        $this->authorizeTrip($user, $trip);
        $this->assertDeliveryDay($trip);
    }

    /**
     * Changing what a customer on the list gets. Any stop, not only the next
     * one: the customer may call before the driver is there.
     *
     * @throws AuthorizationException
     * @throws BusinessRuleException
     */
    public function authorizeChange(User $user, Order $order): void
    {
        if ($order->trip === null || $order->sent_at === null) {
            throw new AuthorizationException('This delivery is not on your list.');
        }

        $this->authorizeSale($user, $order->trip);
    }

    /**
     * A driver who works on their trip has the vehicle: what the drivers before
     * them that day left on it is theirs from now on. Before the delivery day the
     * vehicle is not shared yet, so nothing moves.
     */
    private function takeVehicle(?Trip $trip, User $user): void
    {
        if ($trip !== null && $trip->trip_date <= today()->toDateString()) {
            $this->stock->takeOverEarlierShifts($trip, $user);
        }
    }

    /** The vendors of a later trip may be collected already, its customers have to wait for their day. */
    private function assertDeliveryDay(?Trip $trip): void
    {
        if ($trip !== null && $trip->trip_date > today()->toDateString()) {
            throw new BusinessRuleException(__('This trip delivers on :date. You can only collect from the vendors before that.', [
                'date' => Carbon::parse($trip->trip_date)->translatedFormat('j M Y'),
            ]));
        }
    }

    /** A phone that still shows an ended trip cannot change it any more. */
    private function assertRunning(?Trip $trip): void
    {
        if ($trip?->isEnded()) {
            throw new BusinessRuleException(__('This trip has ended. Ask the office if something has to be changed.'));
        }
    }
}
