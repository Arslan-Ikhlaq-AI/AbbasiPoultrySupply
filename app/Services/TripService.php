<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\TripStatus;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\TripResource;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * A trip pairs one driver with one vehicle for one day.
 *
 * A driver has one trip a day. A vehicle may have several, one after the
 * other (shifts): the first driver collects and delivers part of the work,
 * then hands the vehicle and what is left on it to the next driver.
 */
class TripService
{
    public function __construct(
        private readonly WebhookDispatcher $webhooks,
        private readonly StockService $stock,
        private readonly OrderService $orders,
    ) {}

    public function create(string $date, Driver $driver, Vehicle $vehicle, ?string $note = null, ?User $by = null): Trip
    {
        $this->assertFree($date, $driver, $vehicle);

        $trip = Trip::create([
            'trip_date' => $date,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            // Already out with someone else today: this driver takes it over after them.
            'shift' => $this->nextShiftNumber($date, $vehicle),
            'note' => $note,
            'created_by' => $by?->id,
        ]);

        return $this->announce($trip, $by);
    }

    public function update(Trip $trip, Driver $driver, Vehicle $vehicle, ?string $note = null, ?User $by = null): Trip
    {
        $this->assertFree($trip->trip_date, $driver, $vehicle, $trip);

        $oldVehicle = $trip->vehicle_id;

        DB::transaction(function () use ($trip, $driver, $vehicle, $note, $oldVehicle) {
            $trip->update([
                'driver_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
                // Moved to another vehicle: last in line there.
                'shift' => $oldVehicle === $vehicle->id ? $trip->shift : $this->nextShiftNumber($trip->trip_date, $vehicle),
                'note' => $note,
            ]);

            if ($oldVehicle !== $vehicle->id) {
                $this->renumberShifts($trip->trip_date, $oldVehicle);
            }
        });

        return $this->announce($trip->refresh(), $by);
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
            $trip->orders()->update(['trip_id' => null, 'sent_at' => null]);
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

        $result = DB::transaction(function () use ($from, $to, $moveOpenWork, $by): array {
            $stock = [];

            foreach (PoultryType::cases() as $type) {
                if ($movement = $this->stock->handOver($from, $to, $type, $by)) {
                    $stock[$type->value] = (float) $movement->quantity;
                }
            }

            $orders = 0;
            $pickups = 0;

            if ($moveOpenWork) {
                $orders = $this->orders->assign(
                    $from->orders()->whereIn('status', OrderStatus::open())->get(),
                    $to,
                    $by,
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

    private function announce(Trip $trip, ?User $by): Trip
    {
        $trip->load('driver', 'vehicle');

        Activity::log('trip.assigned', "Assigned {$trip->vehicle->plate_number} to {$trip->driver->name} for {$trip->trip_date}", $trip, user: $by);

        $this->webhooks->dispatch(WebhookEvent::VehicleAssigned, ['trip' => (new TripResource($trip))->resolve()]);

        return $trip;
    }

    /** A driver drives one vehicle a day; a vehicle may be shared by several drivers in turn. */
    private function assertFree(string $date, Driver $driver, Vehicle $vehicle, ?Trip $except = null): void
    {
        $taken = Trip::query()
            ->where('trip_date', $date)
            ->where('driver_id', $driver->id)
            ->when($except, fn ($q) => $q->whereKeyNot($except?->id))
            ->exists();

        if ($taken) {
            throw new BusinessRuleException(__(':name already has a vehicle on this day.', ['name' => $driver->name]));
        }
    }

    private function nextShiftNumber(string $date, Vehicle $vehicle): int
    {
        return (int) Trip::query()->where('trip_date', $date)->where('vehicle_id', $vehicle->id)->max('shift') + 1;
    }

    /** Close the gap a removed (or moved) driver left: 1, 3 becomes 1, 2. */
    private function renumberShifts(string $date, int $vehicleId): void
    {
        Trip::query()
            ->where('trip_date', $date)
            ->where('vehicle_id', $vehicleId)
            ->orderBy('shift')
            ->orderBy('id')
            ->get()
            ->each(function (Trip $trip, int $i) {
                if ($trip->shift !== $i + 1) {
                    $trip->update(['shift' => $i + 1]);
                }
            });
    }
}
