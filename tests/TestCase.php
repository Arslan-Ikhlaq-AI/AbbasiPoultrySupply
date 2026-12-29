<?php

namespace Tests;

use App\Enums\PoultryType;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Services\StockService;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Laravel\Fortify\Features;

abstract class TestCase extends BaseTestCase
{
    /**
     * Set the day's selling rate for every type, as the office does each
     * morning. Orders may only go to a driver once their day's rate is set.
     *
     * @param  array<string, float>  $rates
     */
    protected function setSellingRates(?string $date = null, array $rates = ['broiler' => 560, 'breeder' => 450, 'layer' => 400]): void
    {
        foreach ($rates as $type => $rate) {
            SellingRate::query()->firstOrCreate(
                ['rate_date' => $date ?? today()->toDateString(), 'poultry_type' => $type],
                ['rate' => $rate],
            );
        }
    }

    protected function skipUnlessFortifyHas(string $feature, ?string $message = null): void
    {
        if (! Features::enabled($feature)) {
            $this->markTestSkipped($message ?? "Fortify feature [{$feature}] is not enabled.");
        }
    }

    /** Puts stock on a trip's vehicle: a driver cannot deliver more than is on it. */
    protected function fillVehicle(Trip $trip, PoultryType $type, float $quantity): void
    {
        $stock = app(StockService::class);
        $stock->adjustTo($type, $stock->warehouseBalance($type) + $quantity, 'Counted');
        $stock->load($type, $quantity, $trip);
    }
}
