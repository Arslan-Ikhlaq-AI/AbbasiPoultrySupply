<?php

namespace Database\Factories;

use App\Models\Vehicle;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Vehicle>
 */
class VehicleFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => 'Truck '.fake()->unique()->numberBetween(1, 9999),
            'plate_number' => strtoupper(fake()->unique()->bothify('???-####')),
            'capacity_kg' => 2000,
            'is_active' => true,
        ];
    }
}
