<?php

namespace Tests\Feature\Purchasing;

use App\Enums\PoultryType;
use App\Models\DailyRate;
use App\Models\Purchase;
use App\Models\Vendor;
use App\Services\PurchasePlanService;
use App\Services\RateService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * A vendor's rate is given one day and settles (we buy at it) on its
 * settlement day, normally the next. The purchase plan, and so the purchases
 * every report adds up, go by the settlement day.
 */
class SettlementDateTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_rate_given_on_the_17th_is_used_for_the_purchase_of_the_18th(): void
    {
        $vendor = Vendor::factory()->create();
        app(RateService::class)->record($vendor, PoultryType::Broiler, '2026-12-17', 520);

        $plans = app(PurchasePlanService::class);

        // Not on the day it was given ...
        $this->assertNull($plans->vendorRate($vendor, PoultryType::Broiler, '2026-12-17'));

        // ... but on the settlement day.
        $item = $plans->addItem($plans->forDate('2026-12-18'), $vendor, PoultryType::Broiler, 100);
        $this->assertSame('520.0000', (string) $item->rate);

        $plans->collect($item, 100);

        $purchase = Purchase::sole();
        $this->assertSame('2026-12-18', substr((string) $purchase->purchase_date, 0, 10));
        $this->assertSame('52000.00', (string) $purchase->amount);
    }

    public function test_a_whatsapp_or_api_rate_without_a_settlement_date_settles_the_next_day(): void
    {
        $rate = DailyRate::create([
            'vendor_id' => Vendor::factory()->create()->id,
            'rate_date' => '2026-12-31',
            'rate' => 500,
        ]);

        $this->assertSame('2027-01-01', $rate->settlement_date);
    }
}
