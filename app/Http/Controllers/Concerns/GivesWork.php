<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Services\TripService;

/**
 * Orders and pickups are given to a trip, or to a driver: then they go on that
 * driver's trip for the day, and a trip is made for them when there is none.
 */
trait GivesWork
{
    /**
     * @return array<string, list<string>>
     */
    protected function targetRules(): array
    {
        return [
            'trip_id' => ['nullable', 'integer', 'exists:trips,id'],
            'driver_id' => ['nullable', 'integer', 'exists:drivers,id'],
            // Only for a driver without a trip: the new trip's vehicle, and the day it is made.
            'vehicle_id' => ['nullable', 'integer', 'exists:vehicles,id'],
            'created_date' => ['nullable', 'date_format:Y-m-d'],
        ];
    }

    /**
     * The trip the work goes on, or null when neither a trip nor a driver was
     * chosen. Call it inside a transaction: a trip made here must not stay
     * behind when giving the work fails.
     *
     * @param  array<string, mixed>  $data  validated with targetRules()
     * @param  string  $date  the day of the work
     * @param  bool  $delivering  false for pickups only, which may go on a trip that delivers later
     */
    protected function targetTrip(array $data, string $date, ?User $by, bool $delivering = true): ?Trip
    {
        if (isset($data['trip_id'])) {
            return $this->one(Trip::class, $data['trip_id'])->load('driver', 'vehicle');
        }

        if (! isset($data['driver_id'])) {
            return null;
        }

        return app(TripService::class)->forDriver(
            $date,
            $this->one(Driver::class, $data['driver_id']),
            $this->maybe(Vehicle::class, $data['vehicle_id'] ?? null),
            $by,
            $data['created_date'] ?? null,
            $delivering,
        );
    }

    /**
     * The drivers and vehicles to choose from, for pages that give work out.
     *
     * @return array<string, mixed>
     */
    protected function fleetOptions(): array
    {
        return [
            'drivers' => Driver::query()->active()->orderBy('name')->get(['id', 'name']),
            'vehicles' => Vehicle::query()->active()->orderBy('plate_number')->get(['id', 'name', 'plate_number']),
        ];
    }
}
