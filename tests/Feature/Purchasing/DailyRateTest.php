<?php

namespace Tests\Feature\Purchasing;

use App\Enums\RateSource;
use App\Models\DailyRate;
use App\Models\User;
use App\Models\Vendor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class DailyRateTest extends TestCase
{
    use RefreshDatabase;

    public function test_rates_are_listed_lowest_first_with_pending_vendors(): void
    {
        $date = '2026-11-29';
        $pricey = Vendor::factory()->create(['name' => 'Pricey Farm']);
        $cheap = Vendor::factory()->create(['name' => 'Cheap Farm']);
        $middle = Vendor::factory()->create(['name' => 'Middle Farm']);
        Vendor::factory()->create(['name' => 'Waiting Farm']);
        Vendor::factory()->inactive()->create(['name' => 'Closed Farm']);

        DailyRate::factory()->for($pricey)->create(['rate_date' => $date, 'rate' => 540]);
        DailyRate::factory()->for($cheap)->create(['rate_date' => $date, 'rate' => 505.5]);
        DailyRate::factory()->for($middle)->create(['rate_date' => $date, 'rate' => 520]);
        DailyRate::factory()->for($cheap)->create(['rate_date' => '2026-11-28', 'rate' => 510]);

        $this->actingAs(User::factory()->create())
            ->get(route('rates.index', ['date' => $date]))
            ->assertInertia(fn (Assert $page) => $page
                ->component('rates/index')
                ->where('date', $date)
                ->where('rates.0.vendor.name', 'Cheap Farm')
                ->where('rates.0.rate', 505.5)
                ->where('rates.0.previous_rate', 510)
                ->where('rates.1.vendor.name', 'Middle Farm')
                ->where('rates.2.vendor.name', 'Pricey Farm')
                ->where('rates.2.previous_rate', null)
                ->has('pending', 1)
                ->where('pending.0.name', 'Waiting Farm')
                ->where('summary.lowest', 505.5)
                ->where('summary.highest', 540)
                ->where('summary.reported', 3)
                ->where('summary.active_vendors', 4)
            );
    }

    public function test_an_invalid_date_falls_back_to_today(): void
    {
        $this->actingAs(User::factory()->create())
            ->get(route('rates.index', ['date' => 'not-a-date']))
            ->assertInertia(fn (Assert $page) => $page->where('date', today()->toDateString()));
    }

    public function test_a_rate_can_be_entered_manually(): void
    {
        $user = User::factory()->create();
        $vendor = Vendor::factory()->create();

        $this->actingAs($user)
            ->post(route('rates.store'), [
                'vendor_id' => $vendor->id,
                'rate_date' => '2026-11-29',
                'rate' => '518.50',
                'quantity' => '1200',
                'note' => 'Confirmed on call',
            ])
            ->assertRedirect(route('rates.index', ['date' => '2026-11-29']));

        $rate = DailyRate::sole();
        $this->assertSame('518.50', $rate->rate);
        $this->assertSame(1200, $rate->quantity);
        $this->assertSame(RateSource::Manual, $rate->source);
        $this->assertSame($user->id, $rate->recorded_by);
    }

    public function test_entering_a_rate_again_for_the_same_day_replaces_it(): void
    {
        $vendor = Vendor::factory()->create();
        DailyRate::factory()->for($vendor)->create([
            'rate_date' => '2026-11-29', 'rate' => 530, 'source' => RateSource::WhatsApp,
        ]);

        $this->actingAs(User::factory()->create())
            ->post(route('rates.store'), [
                'vendor_id' => $vendor->id, 'rate_date' => '2026-11-29', 'rate' => 525,
            ]);

        $rate = DailyRate::sole();
        $this->assertSame('525.00', $rate->rate);
        $this->assertSame(RateSource::Manual, $rate->source);
    }

    public function test_rate_validation(): void
    {
        $this->actingAs(User::factory()->create())
            ->post(route('rates.store'), ['vendor_id' => 999, 'rate_date' => '29/11/2026', 'rate' => 0])
            ->assertSessionHasErrors(['vendor_id', 'rate_date', 'rate']);
    }

    public function test_a_rate_can_be_removed(): void
    {
        $rate = DailyRate::factory()->create(['rate_date' => '2026-11-29']);

        $this->actingAs(User::factory()->create())
            ->delete(route('rates.destroy', $rate))
            ->assertRedirect(route('rates.index', ['date' => '2026-11-29']));

        $this->assertModelMissing($rate);
    }
}
