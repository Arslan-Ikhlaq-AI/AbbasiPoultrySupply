<?php

namespace Database\Factories;

use App\Models\Driver;
use App\Models\Trip;
use App\Models\Vehicle;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Trip>
 */
class TripFactory extends Factory
{
    public function definition(): array
    {
        return [
            'trip_date' => today()->toDateString(),
            'driver_id' => Driver::factory(),
            'vehicle_id' => Vehicle::factory(),
        ];
    }
}
