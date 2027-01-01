<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\TransferStatus;
use App\Enums\TripStatus;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\TripResource;
use App\Models\Driver;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use App\Models\Vehicle;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A trip is one vehicle with its driver(s), made on one day (created date) and
 * delivering on one day (delivery date, stored as trip_date).
 *
 * Every driver on the trip has their own Trip record with their own pickups,
 * orders and stock; a driver has one per delivery day. With several drivers
 * they take the vehicle one after the other (shifts): the first collects and
 * delivers part of the work, then hands the vehicle and what is left on it to
 * the next. All records of one trip share the vehicle and both dates.
 */
class TripService
{
    public function __construct(
        private readonly WebhookDispatcher $webhooks,
        private readonly StockService $stock,
        private readonly OrderService $orders,
        private readonly PurchasePlanService $plans,
        private readonly TripTransferService $transfers,
    ) {}

    /**
     * @param  string  $date  the delivery date
     * @param  string|null  $createdDate  the day the trip is made; today when left out
     */
    public function create(string $date, Driver $driver, Vehicle $vehicle, ?string $note = null, ?User $by = null, ?string $createdDate = null): Trip
    {
        $this->assertFree($date, $driver);

        // Already out with someone else that day: this driver joins that trip and takes over after them.
        $joins = $this->onVehicle($date, $vehicle->id)->first();
        $createdDate = $joins->created_date ?? $createdDate ?? min(today()->toDateString(), $date);
        $this->assertDates($createdDate, $date);

        $trip = Trip::create([
            'trip_date' => $date,
            'created_date' => $createdDate,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'shift' => $this->nextShiftNumber($date, $vehicle->id),
            'note' => $note,
            'created_by' => $by?->id,
        ]);

        $trip = $this->announce($trip, $by);

        // Waiting orders of the customers this driver normally delivers to are theirs at once.
        $this->orders->giveToUsualDrivers($date, null, $by);

        return $trip;
    }

    /**
     * Make one trip with all its drivers, in the order they take the vehicle.
     *
     * @param  iterable<Driver>  $drivers
     * @return Collection<int, Trip>
     */
    public function start(string $date, Vehicle $vehicle, iterable $drivers, ?string $note = null, ?User $by = null, ?string $createdDate = null): Collection
    {
        return DB::transaction(fn () => collect($drivers)
            ->map(fn (Driver $driver) => $this->create($date, $driver, $vehicle, $note, $by, $createdDate))
            ->values());
    }

    /**
     * Work is given to a driver instead of a trip: it goes on the trip they have
     * for that day. Without one, a trip is made for them on $vehicle; with no
     * vehicle chosen the office is asked for it.
     *
     * @param  bool  $delivering  the trip has to deliver on $date (orders); otherwise it
     *                            only has to be going on that day (vendor pickups)
     */
    public function forDriver(string $date, Driver $driver, ?Vehicle $vehicle = null, ?User $by = null, ?string $createdDate = null, bool $delivering = true): Trip
    {
        $theirs = Trip::query()->with('driver', 'vehicle')->where('driver_id', $driver->id);

        $trip = $theirs->clone()->where('trip_date', $date)->first();

        if ($trip === null && ! $delivering) {
            $trip = $theirs->goingOn($date)->whereNull('ended_at')->orderBy('trip_date')->first();
        }

        if ($trip !== null) {
            $trip->assertNotEnded();

            return $trip;
        }

        if ($vehicle === null) {
            throw ValidationException::withMessages([
                'vehicle_id' => __(':name has no trip for this day. Choose a vehicle to make one.', ['name' => $driver->name]),
            ]);
        }

        return $this->create($date, $driver, $vehicle, null, $by, $createdDate);
    }

    /**
     * Number the trips "Trip 1, 2, 3..." within their delivery day, in the order
     * they were made. The drivers of one vehicle are on the same trip.
     *
     * @template T of Collection<int, Trip>
     *
     * @param  T  $trips
     * @return T
     */
    public function number(Collection $trips): Collection
    {
        $numbers = Trip::query()
            ->whereIn('trip_date', $trips->pluck('trip_date')->unique())
            ->orderBy('id')
            ->get(['id', 'trip_date', 'vehicle_id'])
            ->groupBy('trip_date')
            ->map(fn (Collection $day) => $day->pluck('vehicle_id')->unique()->values()->flip());

        $trips->each(function (Trip $trip) use ($numbers): void {
            $trip->number = $numbers[$trip->trip_date][$trip->vehicle_id] + 1;
        });

        return $trips;
    }

    /**
     * Change the driver or the vehicle of one driver's record, and the dates of
     * the whole trip. Dates left out stay as they are.
     */
    public function update(Trip $trip, Driver $driver, Vehicle $vehicle, ?string $note = null, ?User $by = null, ?string $date = null, ?string $createdDate = null): Trip
    {
        $date ??= $trip->trip_date;
        $createdDate ??= min($trip->created_date, $date);
        $this->assertDates($createdDate, $date);
        $this->assertFree($trip->trip_date, $driver, $trip);

        $newDates = $date !== $trip->trip_date || $createdDate !== $trip->created_date;
        $oldVehicle = $trip->vehicle_id;

        DB::transaction(function () use ($trip, $driver, $vehicle, $note, $oldVehicle, $newDates, $date, $createdDate) {
            $moved = $oldVehicle !== $vehicle->id;
            $joins = $moved ? $this->onVehicle($trip->trip_date, $vehicle->id)->first() : null;

            $trip->update([
                'driver_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
                // Moved to another vehicle: last in line there, on that trip's dates.
                'shift' => $moved ? $this->nextShiftNumber($trip->trip_date, $vehicle->id) : $trip->shift,
                'created_date' => $joins->created_date ?? $trip->created_date,
                'note' => $note,
            ]);

            if ($moved) {
                $this->renumberShifts($trip->trip_date, $oldVehicle);
            }

            if ($newDates) {
                $this->changeDates($trip, $date, $createdDate);
            }
        });

        return $this->announce($trip->refresh(), $by);
    }

    /** Both dates belong to the whole trip, so every driver on it moves along. */
    private function changeDates(Trip $trip, string $date, string $createdDate): void
    {
        $drivers = $this->onVehicle($trip->trip_date, $trip->vehicle_id)->with('driver')->get();

        if ($date !== $trip->trip_date) {
            // Orders are for one day, and stock was counted on it.
            $busy = $drivers->contains(fn (Trip $t) => $t->orders()->exists() || $t->pickups()->exists() || $t->stockMovements()->exists());

            if ($busy) {
                throw new BusinessRuleException(__('This trip already has orders, pickups or stock. Take them back first, then change its delivery date.'));
            }
        }

        $tooEarly = $drivers->contains(fn (Trip $t) => $t->pickups()->whereHas('plan', fn ($q) => $q->where('plan_date', '<', $createdDate))->exists());

        if ($tooEarly) {
            throw new BusinessRuleException(__('This trip has a pickup planned before that created date.'));
        }

        foreach ($drivers as $row) {
            if ($date !== $row->trip_date) {
                $this->assertFree($date, $row->driver, $row);
                $row->shift = $this->nextShiftNumber($date, $row->vehicle_id);
            }

            $row->fill(['trip_date' => $date, 'created_date' => $createdDate])->save();
        }

        // Joined a trip this vehicle already had on the new day.
        $this->onVehicle($date, $trip->vehicle_id)->reorder()->update(['created_date' => $createdDate]);
    }

    /**
     * The last day before $date that had drivers out, and its driver + vehicle pairs
     * that can work again on $date: both still active and the driver not already out
     * that day. (A vehicle that is already out is shared again, in shifts.)
     *
     * @return array{date: string, trips: Collection<int, Trip>}|null
     */
    public function lastDay(string $date): ?array
    {
        $last = Trip::query()->where('trip_date', '<', $date)->max('trip_date');

        if ($last === null) {
            return null;
        }

        $trips = Trip::query()
            ->with('driver', 'vehicle')
            ->where('trip_date', $last)
            ->whereHas('driver', fn ($q) => $q->where('is_active', true))
            ->whereHas('vehicle', fn ($q) => $q->where('is_active', true))
            ->whereNotIn('driver_id', Trip::query()->where('trip_date', $date)->select('driver_id'))
            // Shift order is kept: the first driver on a vehicle is added first again.
            ->orderBy('shift')
            ->orderBy('id')
            ->get();

        return $trips->isEmpty() ? null : ['date' => (string) $last, 'trips' => $trips];
    }

    /**
     * Put the same drivers on the same vehicles as on the last working day.
     *
     * @return int how many drivers were added
     */
    public function repeatLastDay(string $date, ?User $by = null): int
    {
        $last = $this->lastDay($date);

        if ($last === null) {
            throw new BusinessRuleException(__('There is no earlier day to copy the drivers from.'));
        }

        return DB::transaction(function () use ($last, $date, $by): int {
            foreach ($last['trips'] as $trip) {
                $this->create($date, $trip->driver, $trip->vehicle, null, $by);
            }

            return $last['trips']->count();
        });
    }

    /** Remove a trip; its orders and pickups go back to "no driver yet". */
    public function delete(Trip $trip): void
    {
        $started = $trip->orders()->whereNotIn('status', [...OrderStatus::open(), OrderStatus::Cancelled])->exists()
            || $trip->pickups()->where('status', PickupStatus::Collected)->exists();

        if ($started) {
            throw new BusinessRuleException(__('This driver has already collected or delivered today, so the assignment cannot be removed.'));
        }

        if ($trip->stockMovements()->exists()) {
            throw new BusinessRuleException(__('Stock was already moved on or off this driver\'s vehicle, so the assignment cannot be removed.'));
        }

        DB::transaction(function () use ($trip) {
            $trip->orders()->update(['trip_id' => null, 'stop_number' => null, 'sent_at' => null]);
            $trip->pickups()->update(['trip_id' => null, 'sent_at' => null]);
            $trip->delete();

            $this->renumberShifts($trip->trip_date, $trip->vehicle_id);
        });
    }

    /**
     * The vehicle changes driver: what is still on it goes from this driver's trip to
     * the next driver's, and this driver's day is done. With $moveOpenWork the
     * deliveries and pickups this driver has not done yet go to the next driver too.
     *
     * @return array{to: Trip, stock: array<string, float>, orders: int, pickups: int}
     */
    public function handOver(Trip $from, bool $moveOpenWork = true, ?User $by = null): array
    {
        $from->load('driver', 'vehicle');
        $to = $from->nextShift()?->load('driver', 'vehicle');

        if ($to === null) {
            throw new BusinessRuleException(__('No other driver takes :plate_number after :name today. Add the next driver on this vehicle first.', [
                'plate_number' => $from->vehicle->plate_number,
                'name' => $from->driver->name,
            ]));
        }

        $to->assertNotEnded();

        $result = DB::transaction(function () use ($from, $to, $moveOpenWork, $by): array {
            $stock = [];

            foreach (PoultryType::cases() as $type) {
                if ($movement = $this->stock->handOver($from, $to, $type, $by)) {
                    $stock[$type->value] = (float) $movement->quantity;
                }
            }

            $orders = 0;
            $pickups = 0;

            // The birds are with the next driver, so they give (or take) what was planned.
            $this->transfers->moveOn($from, $to, taking: $moveOpenWork);

            if ($moveOpenWork) {
                $orders = $this->orders->assign(
                    $from->orders()->whereIn('status', OrderStatus::open())->inRouteOrder()->get(),
                    $to,
                    $by,
                    // The next driver goes on with the route as the first one was driving it.
                    keepSequence: true,
                );

                // Pickups already on the first driver's phone appear on the next driver's straight away.
                $pickups = $from->pickups()->where('status', PickupStatus::Pending)->update(['trip_id' => $to->id]);

                $sent = $to->orders()->whereNotNull('sent_at')->exists() || $to->pickups()->whereNotNull('sent_at')->exists();

                if ($sent && $to->status === TripStatus::Planned) {
                    $to->update(['status' => TripStatus::Dispatched, 'dispatched_at' => now()]);
                }
            }

            $from->update(['status' => TripStatus::Completed, 'completed_at' => $from->completed_at ?? now()]);

            return ['to' => $to, 'stock' => $stock, 'orders' => $orders, 'pickups' => $pickups];
        });

        $carried = collect($result['stock'])
            ->map(fn (float $quantity, string $type) => PoultryType::from($type)->format($quantity).' '.PoultryType::from($type)->label())
            ->implode(', ');

        Activity::log(
            'trip.handed_over',
            "{$from->driver->name} handed {$from->vehicle->plate_number} to {$to->driver->name}".($carried === '' ? '' : " with {$carried}"),
            $from,
            ['to_trip_id' => $to->id, 'stock' => $result['stock'], 'orders' => $result['orders'], 'pickups' => $result['pickups']],
            $by,
        );

        return $result;
    }

    /**
     * Kept for the API. Work is on the driver's phone as soon as it is given to
     * them (see OrderService::assign and PurchasePlanService::push), so there is
     * normally nothing left to send. Pickups without a rate still wait.
     *
     * @return array{orders: int, pickups: int, waiting: int}
     */
    public function send(Trip $trip, ?User $by = null): array
    {
        $trip->assertNotEnded();

        return DB::transaction(function () use ($trip, $by): array {
            $pickups = $this->plans->sendTrip($trip, $by);

            $orders = $this->orders->send(
                $trip->orders()->whereIn('status', [OrderStatus::Pending, OrderStatus::Collected, OrderStatus::InTransit])->get(),
                $by,
            );

            return ['orders' => $orders, 'pickups' => $pickups['sent'], 'waiting' => $pickups['waiting']];
        });
    }

    /**
     * The vehicle is emptied at the warehouse at the end of the trip. The driver
     * says how much really came off it; what is missing (weight loss, dead birds)
     * is written down as a loss, so nothing is left on the vehicle.
     *
     * @param  array<string, float>  $quantities  poultry type => unloaded (kg / pieces), for every type still on the vehicle
     * @return array{returned: array<string, float>, lost: array<string, float>}
     */
    public function unload(Trip $trip, array $quantities, ?User $by = null): array
    {
        $trip->assertNotEnded();
        $this->assertWorkDone($trip, __('The vehicle cannot be emptied yet: :orders delivery(s) and :pickups pickup(s) are not finished.'));

        return DB::transaction(function () use ($trip, $quantities, $by): array {
            // A second tap must not unload the same birds again.
            Trip::query()->whereKey($trip->id)->lockForUpdate()->first();
            $returned = [];
            $lost = [];

            foreach (PoultryType::cases() as $type) {
                $left = $this->stock->tripBalance($trip, $type);

                if ($left < 0.01) {
                    continue;
                }

                if (! isset($quantities[$type->value])) {
                    throw new BusinessRuleException(__('Enter how much :type you unloaded. There is still :quantity in the vehicle.', ['type' => __($type->label()), 'quantity' => $type->format($left)]));
                }

                [$back, $short] = $this->comeOff($trip, $type, $left, $quantities[$type->value], $by);

                if ($back > 0) {
                    $returned[$type->value] = $back;
                }

                if ($short > 0) {
                    $lost[$type->value] = $short;
                }
            }

            return ['returned' => $returned, 'lost' => $lost];
        });
    }

    /**
     * $quantity of a type comes off the vehicle into the warehouse; what is
     * missing from the $left that should be on it is written down as a loss.
     *
     * @return array{0: float, 1: float} returned, lost
     */
    private function comeOff(Trip $trip, PoultryType $type, float $left, float $quantity, ?User $by): array
    {
        $this->stock->assertOnVehicle($trip, $type, $quantity);
        $quantity = round(min($quantity, $left), 2);
        $short = round($left - $quantity, 2);

        if ($quantity > 0) {
            $this->stock->returnToWarehouse($type, $quantity, $trip, $by);
        }

        if ($short >= 0.01) {
            $this->stock->loss($type, $short, StockService::SHORT_AT_UNLOADING, $trip, $by);
        }

        return [max(0, $quantity), $short >= 0.01 ? $short : 0.0];
    }

    /**
     * Nothing stays on a finished trip, in either direction:
     *   something is left      -> it goes back to the warehouse ($unloaded says how
     *                             much really came off; the rest is a loss)
     *   more went out than in  -> the difference came from the warehouse stock
     *
     * @param  array<string, float>  $unloaded  poultry type => kg / pieces that came off; a type left out came back in full
     */
    private function emptyVehicle(Trip $trip, array $unloaded, ?User $by): void
    {
        foreach (PoultryType::cases() as $type) {
            $left = $this->stock->tripBalance($trip, $type);

            if ($left >= 0.01) {
                $this->comeOff($trip, $type, $left, $unloaded[$type->value] ?? $left, $by);
            } elseif ($left <= -0.01) {
                $this->stock->settleTrip($trip, $type, 'return', $by);
            }
        }
    }

    /**
     * The trip is finished, in one step: it leaves the driver's app, whatever
     * day it is for. Everything on it has to be collected and delivered (or
     * marked as not delivered). What is left stays on the vehicle for the driver
     * who has it next that day; without one it goes back to the warehouse here,
     * and what the driver delivered beyond what was on the vehicle is taken
     * from the warehouse (see emptyVehicle). So an ended trip never has stock.
     *
     * @param  array<string, float>|null  $unloaded  poultry type => what really came off the vehicle (kg / pieces);
     *                                               left out = everything that should be on it came back
     * @param  bool  $takeBack  the office ends it with work still open: that work goes back to "not given to anyone yet"
     */
    public function end(Trip $trip, ?User $by = null, ?array $unloaded = null, bool $takeBack = false): Trip
    {
        if ($trip->isEnded()) {
            return $trip;
        }

        if (! $takeBack) {
            $this->assertWorkDone($trip, __('The trip cannot end yet: :orders delivery(s) and :pickups pickup(s) are not finished. Finish them, or ask the office to take them back.'));
        }

        DB::transaction(function () use ($trip, $by, $unloaded, $takeBack): void {
            // A second tap must not unload the same birds again.
            Trip::query()->whereKey($trip->id)->lockForUpdate()->first();

            if ($takeBack) {
                $this->takeBack($trip, $by);
            }

            $next = $trip->nextShift();

            if ($next !== null && ! $next->isEnded()) {
                $this->transfers->moveOn($trip, $next);
            }

            if (! $takeBack) {
                $this->transfers->assertNothingToGive($trip);
            }

            $this->transfers->cancelForTrip($trip, giving: $takeBack);
            $this->leaveForNextShift($trip, $by);
            $this->emptyVehicle($trip, $unloaded ?? [], $by);

            $trip->update([
                'status' => TripStatus::Completed,
                'completed_at' => $trip->completed_at ?? now(),
                'ended_at' => now(),
            ]);
        });

        $trip->loadMissing('driver', 'vehicle');
        Activity::log('trip.ended', "Ended the trip of {$trip->label()} for {$trip->trip_date}", $trip, user: $by);

        return $trip;
    }

    /**
     * The trips of a day that can end now: not ended yet, and nothing on them is
     * still to collect or deliver. In shift order, so stock moves on correctly.
     *
     * @return Collection<int, Trip>
     */
    public function readyToEnd(string $date): Collection
    {
        return Trip::query()
            ->where('trip_date', $date)
            ->whereNull('ended_at')
            ->whereDoesntHave('orders', fn (Builder $q) => $q->whereIn('status', OrderStatus::open()))
            ->whereDoesntHave('pickups', fn (Builder $q) => $q->where('status', PickupStatus::Pending))
            // Another driver still has to take birds from it.
            ->whereNotIn('id', TripTransfer::query()->where('status', TransferStatus::Pending)->select('from_trip_id'))
            ->orderBy('shift')
            ->orderBy('id')
            ->get();
    }

    /**
     * End every finished trip of the day in one go. What is left on a vehicle
     * goes back to the warehouse in full.
     *
     * @return int how many trips were ended
     */
    public function endFinished(string $date, ?User $by = null): int
    {
        $trips = $this->readyToEnd($date);

        DB::transaction(fn () => $trips->each(fn (Trip $trip) => $this->end($trip, $by)));

        return $trips->count();
    }

    /** Work that was not done leaves the trip: the office can give it to another driver. */
    private function takeBack(Trip $trip, ?User $by): void
    {
        $this->orders->assign($trip->orders()->whereIn('status', OrderStatus::open())->get(), null, $by);

        $trip->pickups()->where('status', PickupStatus::Pending)->with('plan')->get()
            ->each(fn (PurchasePlanItem $pickup) => $this->plans->assign($pickup, null));
    }

    /** What is still on the vehicle goes to the next driver's trip, when there is one. */
    private function leaveForNextShift(Trip $trip, ?User $by): void
    {
        $next = $trip->nextShift()?->load('driver', 'vehicle');

        if ($next === null || $next->isEnded()) {
            return;
        }

        $stock = [];

        foreach (PoultryType::cases() as $type) {
            if ($movement = $this->stock->handOver($trip, $next, $type, $by)) {
                $stock[$type->value] = (float) $movement->quantity;
            }
        }

        if ($stock !== []) {
            $trip->loadMissing('driver');
            $carried = collect($stock)->map(fn (float $q, string $type) => PoultryType::from($type)->format($q).' '.PoultryType::from($type)->label())->implode(', ');
            Activity::log('trip.handed_over', "{$trip->driver->name} left {$carried} on {$next->vehicle->plate_number} for {$next->driver->name}", $trip, ['to_trip_id' => $next->id, 'stock' => $stock], $by);
        }
    }

    /** @param  string  $message  with :orders and :pickups still in it */
    private function assertWorkDone(Trip $trip, string $message): void
    {
        $orders = $trip->orders()->whereIn('status', OrderStatus::open())->count();
        $pickups = $trip->pickups()->where('status', PickupStatus::Pending)->count();

        if ($orders + $pickups > 0) {
            throw new BusinessRuleException(strtr($message, [':orders' => (string) $orders, ':pickups' => (string) $pickups]));
        }
    }

    /** Ended by mistake, or there is more to do: back on the driver's app. */
    public function reopen(Trip $trip, ?User $by = null): Trip
    {
        if (! $trip->isEnded()) {
            return $trip;
        }

        $trip->update([
            'status' => $trip->dispatched_at === null ? TripStatus::Planned : TripStatus::Dispatched,
            'completed_at' => null,
            'ended_at' => null,
        ]);

        $trip->loadMissing('driver', 'vehicle');
        Activity::log('trip.reopened', "Reopened the trip of {$trip->label()} for {$trip->trip_date}", $trip, user: $by);

        return $trip;
    }

    private function announce(Trip $trip, ?User $by): Trip
    {
        $trip->load('driver', 'vehicle');

        Activity::log('trip.assigned', "Assigned {$trip->vehicle->plate_number} to {$trip->driver->name} for {$trip->trip_date}", $trip, user: $by);

        $this->webhooks->dispatch(WebhookEvent::VehicleAssigned, ['trip' => (new TripResource($trip))->resolve()]);

        return $trip;
    }

    /** A driver is on one trip per delivery day; a vehicle may be shared by several drivers in turn. */
    private function assertFree(string $date, Driver $driver, ?Trip $except = null): void
    {
        $taken = Trip::query()
            ->where('trip_date', $date)
            ->where('driver_id', $driver->id)
            ->when($except, fn ($q) => $q->whereKeyNot($except?->id))
            ->exists();

        if ($taken) {
            throw new BusinessRuleException(__(':name already has a trip for this day.', ['name' => $driver->name]));
        }
    }

    private function assertDates(string $createdDate, string $date): void
    {
        if ($createdDate > $date) {
            throw new BusinessRuleException(__('The created date cannot be after the delivery date.'));
        }
    }

    /**
     * The drivers' records of the trip this vehicle makes for a day, in shift order.
     *
     * @return Builder<Trip>
     */
    private function onVehicle(string $date, int $vehicleId): Builder
    {
        return Trip::query()->where('trip_date', $date)->where('vehicle_id', $vehicleId)->orderBy('shift')->orderBy('id');
    }

    private function nextShiftNumber(string $date, int $vehicleId): int
    {
        return (int) $this->onVehicle($date, $vehicleId)->reorder()->max('shift') + 1;
    }

    /** Close the gap a removed (or moved) driver left: 1, 3 becomes 1, 2. */
    private function renumberShifts(string $date, int $vehicleId): void
    {
        $this->onVehicle($date, $vehicleId)
            ->get()
            ->each(function (Trip $trip, int $i) {
                if ($trip->shift !== $i + 1) {
                    $trip->update(['shift' => $i + 1]);
                }
            });
    }
}
