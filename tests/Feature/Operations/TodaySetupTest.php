<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\ActivityLog;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Services\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * "Start the day" on the dashboard: today's selling rate and today's drivers.
 */
class TodaySetupTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create(['name' => 'Ali Abbasi']);
        $this->actingAs($this->user);
    }

    public function test_todays_rates_are_saved_together_and_shown_on_the_dashboard(): void
    {
        $today = today()->toDateString();

        $this->from(route('dashboard'))
            ->post(route('selling-rates.store'), ['rate_date' => $today, 'rates' => ['broiler' => '560', 'breeder' => '450', 'layer' => '310']])
            ->assertRedirect(route('dashboard'));

        $this->assertSame(560.0, SellingRate::rateFor(PoultryType::Broiler, $today));
        $this->assertSame(450.0, SellingRate::rateFor(PoultryType::Breeder, $today));
        $this->assertSame(310.0, SellingRate::rateFor(PoultryType::Layer, $today));
        $this->assertSame(3, ActivityLog::where('action', 'selling_rate.set')->count());

        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page
            ->where('setup.rates.0.poultry_type', 'broiler')
            ->where('setup.rates.0.rate', 560)
            ->where('setup.rates.0.set_today', true)
            ->where('setup.rates.0.set_by', 'Ali Abbasi')
            ->missing('rate_history')
        );
    }

    public function test_an_empty_box_keeps_the_old_rate_and_all_empty_is_refused(): void
    {
        $today = today()->toDateString();
        SellingRate::create(['rate_date' => today()->subDay()->toDateString(), 'poultry_type' => 'breeder', 'rate' => 440]);

        $this->post(route('selling-rates.store'), ['rate_date' => $today, 'rates' => ['broiler' => '560', 'breeder' => '', 'layer' => null]]);

        $this->assertSame(1, SellingRate::where('rate_date', $today)->count());
        $this->assertSame(440.0, SellingRate::rateFor(PoultryType::Breeder, $today));

        $this->post(route('selling-rates.store'), ['rate_date' => $today, 'rates' => ['broiler' => '', 'breeder' => '', 'layer' => '']])
            ->assertSessionHasErrors('rates');
        $this->post(route('selling-rates.store'), ['rate_date' => $today, 'rates' => ['broiler' => '-5']])
            ->assertSessionHasErrors('rates.broiler');
    }

    public function test_yesterdays_rate_is_shown_until_todays_is_saved(): void
    {
        SellingRate::create(['rate_date' => today()->subDays(2)->toDateString(), 'poultry_type' => 'broiler', 'rate' => 540]);

        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page
            ->where('setup.rates.0.rate', 540)
            ->where('setup.rates.0.set_today', false)
            ->where('setup.rates.0.date', today()->subDays(2)->toDateString())
            ->where('setup.rates.1.rate', null)
        );
    }

    public function test_a_new_rate_reaches_todays_open_orders_on_the_standard_rate_only(): void
    {
        $today = today()->toDateString();
        SellingRate::create(['rate_date' => today()->subDay()->toDateString(), 'poultry_type' => 'broiler', 'rate' => 540]);
        $orders = app(OrderService::class);
        $customer = Customer::factory()->create();

        // Taken this morning before today's rate was set: it picked up yesterday's 540.
        $standard = $orders->create($customer, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => null]]);
        // A special price agreed with this customer.
        $special = $orders->create($customer, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 530]]);
        // Already delivered at the old rate: the bill does not change.
        $delivered = $orders->create($customer, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => null]]);
        $orders->deliver($delivered);

        $this->assertSame('540.0000', $standard->items()->sole()->rate);

        $this->post(route('selling-rates.store'), ['rate_date' => $today, 'rates' => ['broiler' => '560']])
            ->assertSessionHas('inertia.flash_data.toast.message', 'Rates saved. 1 open order now uses them.');

        $this->assertSame('560.0000', $standard->items()->sole()->rate);
        $this->assertSame('530.0000', $special->items()->sole()->rate);
        $this->assertSame('540.0000', $delivered->items()->sole()->rate);
    }

    public function test_rate_history_shows_the_rate_in_force_on_every_day(): void
    {
        $this->travelTo(today()->setDay(15));
        $month = today()->format('Y-m');

        SellingRate::create(['rate_date' => today()->subMonth()->toDateString(), 'poultry_type' => 'broiler', 'rate' => 520]);
        SellingRate::create(['rate_date' => today()->setDay(10)->toDateString(), 'poultry_type' => 'broiler', 'rate' => 550, 'set_by' => $this->user->id]);

        $history = null;

        $this->get(route('dashboard', ['history' => $month]))->assertInertia(function ($page) use ($month, &$history) {
            $page->missing('rate_history')
                ->reloadOnly('rate_history', function ($reload) use ($month, &$history) {
                    $reload->where('rate_history.month', $month)
                        ->where('rate_history.prev', today()->subMonth()->format('Y-m'))
                        ->where('rate_history.next', null);
                    $history = $reload->toArray()['props']['rate_history']['days'];
                });
        });

        // Newest day first, up to today.
        $this->assertCount(15, $history);
        $days = collect($history)->keyBy('date');

        $this->assertSame(520, $days[today()->setDay(9)->toDateString()]['rates']['broiler']['rate']);
        $this->assertFalse($days[today()->setDay(9)->toDateString()]['rates']['broiler']['set']);
        $this->assertSame(550, $days[today()->setDay(10)->toDateString()]['rates']['broiler']['rate']);
        $this->assertTrue($days[today()->setDay(10)->toDateString()]['rates']['broiler']['set']);
        $this->assertEquals(30, $days[today()->setDay(10)->toDateString()]['rates']['broiler']['change']);
        $this->assertSame(['Ali Abbasi'], $days[today()->setDay(10)->toDateString()]['set_by']);
        $this->assertSame(550, $days[today()->toDateString()]['rates']['broiler']['rate']);
        $this->assertNull($days[today()->toDateString()]['rates']['layer']['rate']);
    }

    public function test_a_driver_is_added_from_the_dashboard_with_their_last_vehicle_offered(): void
    {
        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create();
        Trip::factory()->create(['trip_date' => today()->subDays(3)->toDateString(), 'driver_id' => $driver->id, 'vehicle_id' => $vehicle->id]);

        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page
            ->where('setup.drivers.0.id', $driver->id)
            ->where('setup.drivers.0.last_vehicle_id', $vehicle->id)
            ->has('setup.vehicles', 1)
        );

        $this->from(route('dashboard'))
            ->post(route('assignments.store'), ['trip_date' => today()->toDateString(), 'driver_id' => $driver->id, 'vehicle_id' => $vehicle->id])
            ->assertRedirect(route('dashboard'));

        $this->assertTrue(Trip::where('trip_date', today()->toDateString())->where('driver_id', $driver->id)->exists());
    }

    public function test_the_same_drivers_as_last_time_can_be_put_out_in_one_go(): void
    {
        $lastDay = today()->subDays(2)->toDateString();
        $bilal = Trip::factory()->create(['trip_date' => $lastDay, 'note' => 'Township first']);
        $asif = Trip::factory()->create(['trip_date' => $lastDay]);
        // Left the job since: not offered again.
        $gone = Trip::factory()->create(['trip_date' => $lastDay]);
        $gone->driver->update(['is_active' => false]);

        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page
            ->where('setup.repeat.date', $lastDay)
            ->has('setup.repeat.drivers', 2)
        );

        $this->from(route('dashboard'))
            ->post(route('assignments.repeat'), ['trip_date' => today()->toDateString()])
            ->assertRedirect(route('dashboard'));

        $today = Trip::where('trip_date', today()->toDateString())->orderBy('id')->get();
        $this->assertSame([$bilal->driver_id, $asif->driver_id], $today->pluck('driver_id')->all());
        $this->assertSame([$bilal->vehicle_id, $asif->vehicle_id], $today->pluck('vehicle_id')->all());
        $this->assertNull($today->first()->note);

        // Once drivers are chosen for today the button goes away.
        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page->where('setup.repeat', null));
    }

    public function test_repeating_with_no_earlier_day_is_refused(): void
    {
        $this->from(route('dashboard'))
            ->post(route('assignments.repeat'), ['trip_date' => today()->toDateString()])
            ->assertRedirect(route('dashboard'));

        $this->assertSame(0, Trip::count());
    }

    public function test_the_cashier_sees_the_rates_but_cannot_change_them(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());

        $this->get(route('dashboard'))->assertOk()->assertInertia(fn ($page) => $page->has('setup.rates', 3));
        $this->post(route('selling-rates.store'), ['rate_date' => today()->toDateString(), 'rates' => ['broiler' => '560']])->assertForbidden();
        $this->post(route('assignments.repeat'), ['trip_date' => today()->toDateString()])->assertForbidden();
    }
}
