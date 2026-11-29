<?php

namespace Tests\Feature\Purchasing;

use App\Models\DailyRate;
use App\Models\User;
use App\Models\Vendor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class VendorTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_cannot_see_vendors(): void
    {
        $this->get(route('vendors.index'))->assertRedirect(route('login'));
    }

    public function test_vendors_page_lists_vendors_with_their_latest_rate(): void
    {
        $vendor = Vendor::factory()->create(['name' => 'Green Valley Farm']);
        DailyRate::factory()->for($vendor)->create(['rate_date' => '2026-11-27', 'rate' => 505]);
        DailyRate::factory()->for($vendor)->create(['rate_date' => '2026-11-28', 'rate' => 512]);

        $this->actingAs(User::factory()->create())
            ->get(route('vendors.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('vendors/index')
                ->has('vendors', 1)
                ->where('vendors.0.name', 'Green Valley Farm')
                ->where('vendors.0.latest_rate.rate', 512)
                ->where('vendors.0.latest_rate.date', '2026-11-28')
                ->where('vendors.0.rates_count', 2)
            );
    }

    public function test_a_vendor_can_be_added_and_the_phone_is_normalised(): void
    {
        $this->actingAs(User::factory()->create())
            ->post(route('vendors.store'), [
                'name' => 'Al-Noor Poultry',
                'contact_person' => 'Tariq',
                'phone' => '0300-1234567',
                'location' => 'Kasur',
                'is_active' => '1',
            ])
            ->assertRedirect(route('vendors.index'));

        $this->assertDatabaseHas('vendors', [
            'name' => 'Al-Noor Poultry',
            'phone' => '923001234567',
            'is_active' => true,
        ]);
    }

    public function test_the_same_phone_cannot_be_used_twice_in_any_format(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->actingAs(User::factory()->create())
            ->post(route('vendors.store'), ['name' => 'Copy', 'phone' => '+92 300 1234567'])
            ->assertSessionHasErrors(['phone' => 'Another vendor already uses this phone number.']);
    }

    public function test_an_invalid_phone_is_rejected(): void
    {
        $this->actingAs(User::factory()->create())
            ->post(route('vendors.store'), ['name' => 'Bad phone', 'phone' => '12'])
            ->assertSessionHasErrors('phone');
    }

    public function test_a_vendor_can_be_updated_and_deactivated(): void
    {
        $vendor = Vendor::factory()->create(['phone' => '923001234567']);

        $this->actingAs(User::factory()->create())
            ->put(route('vendors.update', $vendor), [
                'name' => 'Renamed Farm',
                'phone' => '03001234567', // same number, different format: still allowed
            ])
            ->assertRedirect(route('vendors.index'));

        $vendor->refresh();
        $this->assertSame('Renamed Farm', $vendor->name);
        $this->assertFalse($vendor->is_active); // checkbox left unticked
    }

    public function test_deleting_a_vendor_also_deletes_their_rates(): void
    {
        $vendor = Vendor::factory()->create();
        DailyRate::factory()->for($vendor)->create();

        $this->actingAs(User::factory()->create())
            ->delete(route('vendors.destroy', $vendor))
            ->assertRedirect(route('vendors.index'));

        $this->assertModelMissing($vendor);
        $this->assertDatabaseCount('daily_rates', 0);
    }
}
