<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Which trips are on the driver's app (made today or for today), and how
 * ending a trip takes it off again.
 */
class EndTripTest extends TestCase
{
    use RefreshDatabase;

    private const TODAY = '2026-12-17';

    private const TOMORROW = '2026-12-18';

    private User $office;

    private User $driverUser;

    private Driver $driver;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(self::TODAY.' 19:00');
        $this->office = User::factory()->create();
        $this->driverUser = User::factory()->role(UserRole::Driver)->create();
        $this->driver = Driver::factory()->create(['user_id' => $this->driverUser->id, 'name' => 'Bilal']);
        $this->setSellingRates(self::TODAY);
        $this->setSellingRates(self::TOMORROW);
    }

    private function trip(string $date): Trip
    {
        return Trip::factory()->create(['driver_id' => $this->driver->id, 'trip_date' => $date]);
    }

    private function pickup(Trip $trip, bool $send = true): PurchasePlanItem
    {
        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate($trip->trip_date);
        $item = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 400, 520, $trip);
        $plans->confirm($plan);

        if ($send) {
            $plans->send($plan);
        }

        return $item->fresh();
    }

    private function order(Trip $trip): Order
    {
        $orders = app(OrderService::class);
        $order = $orders->create(Customer::factory()->create(), $trip->trip_date, [['poultry_type' => PoultryType::Broiler, 'quantity' => 200, 'rate' => 560]]);
        $orders->assign([$order], $trip);
        $orders->send([$order->fresh()]);

        return $order->fresh();
    }

    /** @return list<int> */
    private function onTheApp(): array
    {
        Sanctum::actingAs($this->driverUser);

        return array_column(array_column($this->getJson('/api/v1/driver/tasks')->assertOk()->json('data.trips'), 'trip'), 'id');
    }

    public function test_work_shows_on_the_day_it_was_made_and_on_the_day_it_is_for(): void
    {
        $tomorrow = $this->trip(self::TOMORROW);
        $item = $this->pickup($tomorrow, send: false);

        // Given to the driver but not sent yet.
        $this->assertSame([], $this->onTheApp());

        app(PurchasePlanService::class)->send($item->plan);

        // Made this evening for tomorrow: already there.
        $this->assertSame([$tomorrow->id], $this->onTheApp());
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.trip.date', self::TOMORROW)
            ->assertJsonPath('data.trips.0.pickups.0.id', $item->id);

        // Tomorrow it is the day's own trip; the day after it is over.
        $this->travelTo(self::TOMORROW.' 08:00');
        $this->assertSame([$tomorrow->id], $this->onTheApp());
        $this->travelTo('2026-12-19 08:00');
        $this->assertSame([], $this->onTheApp());
    }

    public function test_work_made_earlier_for_a_later_day_waits_for_its_day(): void
    {
        $later = $this->trip('2026-12-20');
        $this->pickup($later);

        $this->travelTo('2026-12-19 08:00');
        $this->assertSame([], $this->onTheApp());
        $this->travelTo('2026-12-20 08:00');
        $this->assertSame([$later->id], $this->onTheApp());
    }

    public function test_the_driver_ends_todays_trip_and_tomorrows_is_next(): void
    {
        $today = $this->trip(self::TODAY);
        $pickup = $this->pickup($today);
        $order = $this->order($today);
        $tomorrow = $this->trip(self::TOMORROW);
        $later = $this->pickup($tomorrow);
        $this->order($tomorrow);

        // Tomorrow's vendors can be collected today, so that trip is there too.
        $this->assertSame([$today->id, $tomorrow->id], $this->onTheApp());

        // Not while there is work left.
        $this->postJson("/api/v1/driver/trips/{$today->id}/end")->assertUnprocessable();

        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 400])->assertOk();
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver")->assertOk();

        // Everything delivered, but it stays until the driver ends it.
        $this->assertSame([$today->id, $tomorrow->id], $this->onTheApp());

        // 200 kg are still in the vehicle: first the warehouse, then the end.
        $this->postJson("/api/v1/driver/trips/{$today->id}/end")->assertUnprocessable();
        $this->assertNull($today->fresh()->ended_at);
        $this->postJson("/api/v1/driver/trips/{$today->id}/unload", ['items' => [['poultry_type' => 'broiler', 'quantity' => 200]]])->assertOk();

        $this->postJson("/api/v1/driver/trips/{$today->id}/end")->assertOk()->assertJsonPath('data.status', 'completed');

        $this->assertSame([$tomorrow->id], $this->onTheApp());
        $this->getJson('/api/v1/driver/tasks')->assertJsonPath('data.trip.id', $tomorrow->id)->assertJsonPath('data.trip_ended', false);

        // A phone that still shows the old list cannot change the ended trip.
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 300])->assertUnprocessable();
        $this->assertSame(0.0, app(StockService::class)->tripBalance($today, PoultryType::Broiler));
        $this->assertSame(200.0, app(StockService::class)->warehouseBalance(PoultryType::Broiler));
        $this->assertTrue($later->fresh()->isSent());
    }

    public function test_an_ended_trip_stays_off_the_app_until_the_office_reopens_it(): void
    {
        $tomorrow = $this->trip(self::TOMORROW);
        $order = $this->order($tomorrow);
        app(OrderService::class)->fail($order, 'Shop closed');

        $this->actingAs($this->office)->post(route('assignments.end', $tomorrow))->assertRedirect();
        $this->assertNotNull($tomorrow->fresh()->ended_at);

        $this->assertSame([], $this->onTheApp());
        $this->getJson('/api/v1/driver/tasks')->assertJsonPath('data.trip', null)->assertJsonPath('data.trip_ended', true);
        $this->travelTo(self::TOMORROW.' 08:00');
        $this->assertSame([], $this->onTheApp());

        // New work cannot disappear onto an ended trip.
        $late = app(OrderService::class)->create(Customer::factory()->create(), self::TOMORROW, [['poultry_type' => PoultryType::Broiler, 'quantity' => 10, 'rate' => 560]]);
        Sanctum::actingAs($this->office);
        $this->postJson("/api/v1/trips/{$tomorrow->id}/assign", ['order_ids' => [$late->id]])->assertUnprocessable();
        $this->assertNull($late->fresh()->trip_id);

        $this->postJson("/api/v1/trips/{$tomorrow->id}/reopen")->assertOk()->assertJsonPath('data.ended_at', null);
        $this->assertSame([$tomorrow->id], $this->onTheApp());
    }

    public function test_a_driver_cannot_end_another_drivers_trip(): void
    {
        $other = Trip::factory()->create(['trip_date' => self::TODAY]);
        Sanctum::actingAs($this->driverUser);

        $this->postJson("/api/v1/driver/trips/{$other->id}/end")->assertForbidden();
        $this->postJson("/api/v1/trips/{$other->id}/end")->assertForbidden();
        $this->assertNull($other->fresh()->ended_at);
    }

    public function test_stock_comes_off_the_trip_the_driver_chose(): void
    {
        $stock = app(StockService::class);
        $stock->adjustTo(PoultryType::Layer, 50, 'Counted');
        $today = $this->trip(self::TODAY);
        $tomorrow = $this->trip(self::TOMORROW);
        $this->pickup($tomorrow);
        $stock->load(PoultryType::Layer, 50, $tomorrow);

        Sanctum::actingAs($this->driverUser);
        $this->postJson('/api/v1/driver/returns', ['trip_id' => $tomorrow->id, 'poultry_type' => 'layer', 'quantity' => 20])->assertCreated();

        $this->assertSame(30.0, $stock->tripBalance($tomorrow, PoultryType::Layer));
        $this->assertSame(0.0, $stock->tripBalance($today, PoultryType::Layer));

        $other = Trip::factory()->create(['trip_date' => self::TODAY]);
        $this->postJson('/api/v1/driver/returns', ['trip_id' => $other->id, 'poultry_type' => 'layer', 'quantity' => 1])->assertForbidden();
    }

    public function test_the_driver_ends_the_trip_in_the_browser(): void
    {
        $trip = $this->trip(self::TODAY);
        app(OrderService::class)->deliver($this->order($trip));

        $this->actingAs($this->driverUser)->get(route('driver.index'))
            ->assertInertia(fn (Assert $page) => $page->component('driver/index')->has('trips', 1)->where('trip_ended', false));
        $this->post(route('driver.trips.end', $trip))->assertRedirect(route('driver.index'));
        $this->get(route('driver.index'))
            ->assertInertia(fn (Assert $page) => $page->has('trips', 0)->where('trip_ended', true));
    }

    public function test_the_list_has_every_trip_and_can_be_filtered(): void
    {
        $today = $this->trip(self::TODAY);
        $this->pickup($today);
        $order = $this->order($today);
        app(OrderService::class)->deliver($order, [], 50000);
        $this->trip('2026-11-01')->forceFill(['ended_at' => now()])->save();
        Trip::factory()->create(['trip_date' => self::TOMORROW, 'driver_id' => Driver::factory()->create(['name' => 'Hamza'])->id]);

        $this->actingAs($this->office)->get(route('trips.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('trips/index')
                ->where('counts', ['all' => 3, 'running' => 2, 'ended' => 1])
                ->has('trips.data', 3)
                ->where('trips.data.0.date', self::TOMORROW)
                ->where('trips.data.1.orders_count', 1)
                ->where('trips.data.1.orders_open', 0)
                ->where('trips.data.1.pickups_open', 1)
                ->where('trips.data.1.sales', 112000)
                ->where('trips.data.1.received', 50000)
                ->where('trips.data.1.left.0.quantity', -200)
                ->where('trips.data.2.date', '2026-11-01')
            );

        $ids = fn (array $query) => collect($this->get(route('trips.index', $query))->inertiaProps('trips.data'))->pluck('date')->all();
        $this->assertSame(['2026-11-01'], $ids(['status' => 'ended']));
        $this->assertSame([self::TOMORROW], $ids(['q' => 'hamza']));
        $this->assertSame([self::TODAY], $ids(['from' => '2026-12-01', 'to' => self::TODAY]));

        $this->actingAs($this->driverUser)->get(route('trips.index'))->assertRedirect(route('driver.index'));
    }
}
