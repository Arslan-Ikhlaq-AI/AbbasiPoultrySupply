<?php

namespace Database\Factories;

use App\Enums\PoultryType;
use App\Enums\RateSource;
use App\Models\DailyRate;
use App\Models\Vendor;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<DailyRate>
 */
class DailyRateFactory extends Factory
{
    public function definition(): array
    {
        return [
            'vendor_id' => Vendor::factory(),
            'rate_date' => today()->toDateString(),
            // Tests buy on the day they set the rate; the app itself defaults to the next day.
            'settlement_date' => fn (array $attributes) => $attributes['rate_date'],
            'poultry_type' => PoultryType::Broiler,
            'rate' => fake()->numberBetween(480, 560),
            'quantity' => fake()->optional()->numberBetween(300, 3000),
            'note' => null,
            'source' => RateSource::Manual,
        ];
    }
}
