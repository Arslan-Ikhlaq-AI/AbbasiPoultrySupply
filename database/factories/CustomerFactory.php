<?php

namespace Database\Factories;

use App\Models\Customer;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Customer>
 */
class CustomerFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => fake()->unique()->company(),
            'phone' => '923'.fake()->unique()->numerify('#########'),
            'contact_person' => fake()->name(),
            'address' => fake()->streetAddress(),
            'area' => fake()->city(),
            'opening_balance' => 0,
            'is_active' => true,
        ];
    }
}
