<?php

namespace Database\Factories;

use App\Enums\PoultryType;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\Vendor;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<PurchasePlanItem>
 */
class PurchasePlanItemFactory extends Factory
{
    public function definition(): array
    {
        return [
            'purchase_plan_id' => fn () => PurchasePlan::firstOrCreate(['plan_date' => today()->toDateString()])->id,
            'vendor_id' => Vendor::factory(),
            'poultry_type' => PoultryType::Broiler,
            'quantity' => 500,
            'rate' => 520,
        ];
    }
}
