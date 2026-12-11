<?php

namespace Tests\Feature\Purchasing;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\PurchasePlanService;
use App\Services\RateService;
use App\Services\WhatsApp\RateMessageParser;
use App\Support\Farm;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A vendor or broker tells us which farm to collect from, and the driver sees it.
 */
class FarmDetailsTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_farm_is_saved_with_a_rate_typed_in(): void
    {
        $this->actingAs(User::factory()->create());
        $vendor = Vendor::factory()->create();

        $this->post(route('rates.store'), [
            'vendor_id' => $vendor->id,
            'rate_date' => today()->toDateString(),
            'poultry_type' => 'broiler',
            'rate' => 20800,
            'rate_unit' => 'maund',
            'farm_name' => '  Al-Noor   Poultry Farm ',
            'farm_address' => 'Kot Abdul Malik, Sheikhupura Road',
            'farm_phone' => '0300-1234567',
        ])->assertRedirect();

        $rate = DailyRate::sole();
        $this->assertSame('Al-Noor Poultry Farm', $rate->farm_name);
        $this->assertSame('Kot Abdul Malik, Sheikhupura Road', $rate->farm_address);
        $this->assertSame('923001234567', $rate->farm_phone);

        $this->get(route('rates.index'))->assertInertia(fn ($page) => $page
            ->where('rates.0.farm.name', 'Al-Noor Poultry Farm')
            ->where('rates.0.farm.phone_display', '+92 300 1234567'));
    }

    public function test_a_wrong_farm_phone_is_refused(): void
    {
        $this->actingAs(User::factory()->create());

        $this->post(route('rates.store'), [
            'vendor_id' => Vendor::factory()->create()->id,
            'rate_date' => today()->toDateString(),
            'rate' => 520,
            'farm_phone' => '12',
        ])->assertSessionHasErrors('farm_phone');
    }

    public function test_the_api_keeps_the_farm_when_a_client_does_not_send_one(): void
    {
        Sanctum::actingAs(User::factory()->role(UserRole::Manager)->create());
        $vendor = Vendor::factory()->create();
        $today = today()->toDateString();

        $this->postJson('/api/v1/rates', ['vendor_id' => $vendor->id, 'rate_date' => $today, 'rate' => 520, 'farm_name' => 'Green Farm'])
            ->assertCreated()
            ->assertJsonPath('data.farm.name', 'Green Farm')
            ->assertJsonPath('data.farm.address', null);

        $this->postJson('/api/v1/rates', ['vendor_id' => $vendor->id, 'rate_date' => $today, 'rate' => 515])
            ->assertCreated()
            ->assertJsonPath('data.farm.name', 'Green Farm');
    }

    public function test_the_driver_sees_the_farm_on_the_pickup_and_it_follows_a_change(): void
    {
        $vendor = Vendor::factory()->create();
        $today = today()->toDateString();
        $yesterday = today()->subDay()->toDateString();
        $rates = app(RateService::class);
        // Given yesterday, so it settles (we buy at it) today.
        $rates->record($vendor, PoultryType::Broiler, $yesterday, 520, farm: Farm::from('Old Farm', 'Muridke', '03001112223'));

        $user = User::factory()->role(UserRole::Driver)->create();
        $trip = Trip::factory()->create(['driver_id' => Driver::factory()->create(['user_id' => $user->id])->id]);
        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate($today);
        $item = $plans->addItem($plan, $vendor, PoultryType::Broiler, 400, trip: $trip);
        $plans->confirm($plan);
        $plans->send($plan);

        $this->assertSame('Old Farm', $item->farm_name);

        // The broker calls back: collect from another farm.
        $rates->record($vendor, PoultryType::Broiler, $yesterday, 520, farm: Farm::from('New Farm', 'Sheikhupura Road', '0300 4445556'));

        Sanctum::actingAs($user);
        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonPath('data.pickups.0.farm.name', 'New Farm')
            ->assertJsonPath('data.pickups.0.farm.address', 'Sheikhupura Road')
            ->assertJsonPath('data.pickups.0.farm.phone', '923004445556');
    }

    public function test_farm_lines_in_a_whatsapp_rate_are_read_and_never_taken_for_the_rate(): void
    {
        $rates = (new RateMessageParser)->parseAll(
            "Salam\nBROILER 20800 MAUND\nLAYER 350\nFARM Al-Noor Broiler Farm\nADDRESS House 12, Kot Abdul Malik\nCONTACT 0300 1234567",
        );

        $this->assertCount(2, $rates);
        $this->assertSame(520.0, $rates[0]->rate);
        $this->assertSame(350.0, $rates[1]->rate);

        foreach ($rates as $rate) {
            $this->assertSame('Al-Noor Broiler Farm', $rate->farm?->name);
            $this->assertSame('House 12, Kot Abdul Malik', $rate->farm?->address);
            $this->assertSame('923001234567', $rate->farm?->phone);
        }
    }

    public function test_urdu_farm_lines_work_and_a_message_without_them_keeps_the_saved_farm(): void
    {
        $parsed = (new RateMessageParser)->parse("برائلر ۵۲۰\nفارم: الحمد فارم\nپتہ: مریدکے\nرابطہ: ۰۳۰۰۱۲۳۴۵۶۷");

        $this->assertSame(520.0, $parsed->rate);
        $this->assertSame('الحمد فارم', $parsed->farm?->name);
        $this->assertSame('مریدکے', $parsed->farm?->address);
        $this->assertSame('923001234567', $parsed->farm?->phone);

        $this->assertNull((new RateMessageParser)->parse('BROILER 520')->farm);
    }
}
