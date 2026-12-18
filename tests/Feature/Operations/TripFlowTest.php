<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\TripStatus;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The office's day: make a trip (created date, delivery date, drivers), give it
 * the vendors and customers, send it; then what each driver sees, and unloading.
 */
class TripFlowTest extends TestCase
{
    use RefreshDatabase;

    private const TODAY = '2026-12-17';

    private const TOMORROW = '2026-12-18';

    private User $office;

    private Vehicle $vehicle;

    private Driver $bilal;

    private Driver $hamza;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(self::TODAY.' 10:00');
        $this->office = User::factory()->create();
        $this->vehicle = Vehicle::factory()->create();
        $this->bilal = Driver::factory()->create(['name' => 'Bilal', 'user_id' => User::factory()->role(UserRole::Driver)->create()->id]);
        $this->hamza = Driver::factory()->create(['name' => 'Hamza', 'user_id' => User::factory()->role(UserRole::Driver)->create()->id]);
        $this->setSellingRates(self::TODAY);
        $this->setSellingRates(self::TOMORROW);
        $this->actingAs($this->office);
    }

    private function trip(string $delivery = self::TODAY, ?string $created = null, ?Driver $driver = null): Trip
    {
        return Trip::factory()->create([
            'trip_date' => $delivery,
            'created_date' => $created ?? self::TODAY,
            'driver_id' => ($driver ?? $this->bilal)->id,
            'vehicle_id' => $this->vehicle->id,
        ]);
    }

    private function order(string $date = self::TODAY, int $kg = 100): Order
    {
        return app(OrderService::class)->create(Customer::factory()->create(), $date, [['poultry_type' => PoultryType::Broiler, 'quantity' => $kg, 'rate' => 560]]);
    }

    private function pickup(string $date = self::TODAY, int $kg = 300): PurchasePlanItem
    {
        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate($date);
        $item = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, $kg, 520);

        return $item->fresh();
    }

    /** @return array<string, mixed> */
    private function phone(Driver $driver): array
    {
        Sanctum::actingAs($driver->user);

        return $this->getJson('/api/v1/driver/tasks')->assertOk()->json('data');
    }

    public function test_a_trip_is_made_with_two_dates_and_several_drivers(): void
    {
        $this->post(route('assignments.store'), [
            'created_date' => self::TODAY,
            'trip_date' => self::TOMORROW,
            'vehicle_id' => $this->vehicle->id,
            'driver_ids' => [$this->hamza->id, $this->bilal->id],
        ])->assertSessionHasNoErrors()->assertRedirect();

        $rows = Trip::query()->orderBy('shift')->get();
        $this->assertSame([$this->hamza->id, $this->bilal->id], $rows->pluck('driver_id')->all());
        $this->assertSame([self::TODAY, self::TODAY], $rows->pluck('created_date')->all());
        $this->assertSame([self::TOMORROW, self::TOMORROW], $rows->pluck('trip_date')->all());

        // One trip to the office, whatever the number of drivers; it is on the list of both days.
        $this->get(route('assignments.index', ['date' => self::TOMORROW]))->assertInertia(fn (Assert $page) => $page
            ->has('trips', 2)
            ->where('trips.0.trip_number', 1)
            ->where('trips.1.trip_number', 1)
            ->where('trips.0.created_date', self::TODAY)
            ->where('trips.0.delivery_date', self::TOMORROW));
        $this->get(route('assignments.index', ['date' => self::TODAY]))->assertInertia(fn (Assert $page) => $page->has('trips', 0)->has('laterTrips', 2));
        $this->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page->has('setup.trips', 2));
    }

    public function test_the_created_date_cannot_be_after_the_delivery_date(): void
    {
        $trip = ['vehicle_id' => $this->vehicle->id, 'driver_ids' => [$this->bilal->id], 'created_date' => self::TOMORROW, 'trip_date' => self::TODAY];

        $this->post(route('assignments.store'), $trip)->assertSessionHasErrors('created_date');
        $this->assertSame(0, Trip::count());

        // Left out, the trip is made today.
        $this->post(route('assignments.store'), [...$trip, 'created_date' => null])->assertSessionHasNoErrors();
        $this->assertSame(self::TODAY, Trip::sole()->created_date);
    }

    public function test_one_busy_driver_leaves_no_half_made_trip(): void
    {
        Trip::factory()->create(['driver_id' => $this->hamza->id, 'trip_date' => self::TODAY]);

        $this->post(route('assignments.store'), [
            'trip_date' => self::TODAY, 'vehicle_id' => $this->vehicle->id, 'driver_ids' => [$this->bilal->id, $this->hamza->id],
        ]);

        $this->assertSame(1, Trip::count());
    }

    public function test_the_dates_of_a_trip_can_be_changed_until_it_has_work(): void
    {
        $first = $this->trip();
        $second = $this->trip(driver: $this->hamza);
        $change = fn (string $delivery) => $this->put(route('assignments.update', $first), [
            'driver_id' => $this->bilal->id, 'vehicle_id' => $this->vehicle->id, 'created_date' => self::TODAY, 'trip_date' => $delivery,
        ]);

        // Every driver on the trip moves along.
        $change(self::TOMORROW)->assertSessionHasNoErrors();
        $this->assertSame(self::TOMORROW, $first->fresh()->trip_date);
        $this->assertSame(self::TOMORROW, $second->fresh()->trip_date);

        app(OrderService::class)->assign([$this->order(self::TOMORROW)], $second->fresh());
        $change('2026-12-19');
        $this->assertSame(self::TOMORROW, $first->fresh()->trip_date);
    }

    public function test_work_is_given_to_a_trip_or_to_a_driver(): void
    {
        $trip = $this->trip();
        [$toTrip, $toDriver, $pickup] = [$this->order(), $this->order(), $this->pickup()];

        $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $trip->id, 'order_ids' => [$toTrip->id], 'pickup_ids' => [$pickup->id]])->assertSessionHasNoErrors();
        // The driver has a trip that day, so it goes there.
        $this->post(route('assignments.give'), ['date' => self::TODAY, 'driver_id' => $this->bilal->id, 'order_ids' => [$toDriver->id]])->assertSessionHasNoErrors();

        $this->assertSame($trip->id, $toTrip->fresh()->trip_id);
        $this->assertSame($trip->id, $toDriver->fresh()->trip_id);
        $this->assertSame($trip->id, $pickup->fresh()->trip_id);
        $this->assertSame(1, Trip::count());
    }

    public function test_a_driver_without_a_trip_needs_one_made_first(): void
    {
        $order = $this->order();
        $give = ['date' => self::TODAY, 'driver_id' => $this->hamza->id, 'order_ids' => [$order->id]];

        $this->post(route('assignments.give'), $give)->assertSessionHasErrors('vehicle_id');
        $this->assertSame(0, Trip::count());
        $this->assertNull($order->fresh()->trip_id);

        $this->post(route('assignments.give'), [...$give, 'vehicle_id' => $this->vehicle->id, 'created_date' => self::TODAY])->assertSessionHasNoErrors();

        $trip = Trip::sole();
        $this->assertSame($this->hamza->id, $trip->driver_id);
        $this->assertSame(self::TODAY, $trip->created_date);
        $this->assertSame($trip->id, $order->fresh()->trip_id);
    }

    public function test_no_trip_is_left_behind_when_giving_the_work_fails(): void
    {
        $tomorrow = $this->order(self::TOMORROW);

        $this->post(route('assignments.give'), [
            'date' => self::TODAY, 'driver_id' => $this->hamza->id, 'vehicle_id' => $this->vehicle->id, 'order_ids' => [$tomorrow->id],
        ]);

        $this->assertSame(0, Trip::count());
        $this->assertNull($tomorrow->fresh()->trip_id);
    }

    public function test_pickups_fit_between_the_two_dates_and_orders_only_on_the_delivery_date(): void
    {
        $trip = $this->trip(self::TOMORROW);
        $today = $this->pickup(self::TODAY);
        $give = fn (array $work) => $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $trip->id, ...$work]);

        $give(['pickup_ids' => [$today->id]]);
        $this->assertSame($trip->id, $today->fresh()->trip_id);

        $late = $this->pickup('2026-12-19');
        $give(['pickup_ids' => [$late->id]]);
        $this->assertNull($late->fresh()->trip_id);

        $order = $this->order(self::TODAY);
        $give(['order_ids' => [$order->id]]);
        $this->assertNull($order->fresh()->trip_id);
    }

    public function test_work_given_to_a_trip_is_on_the_phone_at_once_and_shows_by_its_dates(): void
    {
        $trip = $this->trip(self::TOMORROW);
        $pickup = $this->pickup(self::TODAY);
        $order = $this->order(self::TOMORROW);

        // Nothing given yet: nothing on the phone.
        $this->assertSame([], $this->phone($this->bilal)['trips']);

        // Giving is sending: there is no separate step.
        $this->actingAs($this->office)
            ->post(route('assignments.give'), ['date' => self::TOMORROW, 'trip_id' => $trip->id, 'order_ids' => [$order->id], 'pickup_ids' => [$pickup->id]])
            ->assertRedirect();
        $this->assertNotNull($pickup->fresh()->sent_at);
        $this->assertNotNull($order->fresh()->sent_at);
        $this->assertSame(TripStatus::Dispatched, $trip->fresh()->status);

        // Created today: the vendor is there, the customer waits for the delivery date.
        $today = $this->phone($this->bilal)['trips'][0];
        $this->assertSame([$pickup->id], array_column($today['pickups'], 'id'));
        $this->assertSame([], $today['deliveries']);
        $this->assertSame(['date' => self::TOMORROW, 'count' => 1], $today['deliveries_later']);

        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 300])->assertOk();
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver")->assertUnprocessable();
        $this->postJson("/api/v1/driver/trips/{$trip->id}/end")->assertUnprocessable();

        $this->travelTo(self::TOMORROW.' 08:00');
        $tomorrow = $this->phone($this->bilal)['trips'][0];
        $this->assertSame([$pickup->id], array_column($tomorrow['pickups'], 'id'));
        $this->assertSame([$order->id], array_column($tomorrow['deliveries'], 'id'));
        $this->assertNull($tomorrow['deliveries_later']);
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver")->assertOk();
    }

    public function test_an_order_for_tomorrow_alone_is_not_on_the_phone_today(): void
    {
        $trip = $this->trip(self::TOMORROW);
        $order = $this->order(self::TOMORROW);
        app(OrderService::class)->assign([$order], $trip);

        $this->assertSame([], $this->phone($this->bilal)['trips']);
        $this->travelTo(self::TOMORROW.' 08:00');
        $this->assertSame([$order->id], array_column($this->phone($this->bilal)['trips'][0]['deliveries'], 'id'));
    }

    public function test_drivers_on_one_trip_see_only_their_own_work(): void
    {
        [$bilals, $hamzas] = [$this->trip(), $this->trip(driver: $this->hamza)];
        [$first, $second, $pickup] = [$this->order(), $this->order(), $this->pickup()];
        $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $bilals->id, 'order_ids' => [$first->id], 'pickup_ids' => [$pickup->id]]);
        $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $hamzas->id, 'order_ids' => [$second->id]]);

        $his = $this->phone($this->bilal)['trips'];
        $this->assertCount(1, $his);
        $this->assertSame([$first->id], array_column($his[0]['deliveries'], 'id'));
        $this->assertSame([$pickup->id], array_column($his[0]['pickups'], 'id'));

        $theirs = $this->phone($this->hamza)['trips'];
        $this->assertSame([$second->id], array_column($theirs[0]['deliveries'], 'id'));
        $this->assertSame([], $theirs[0]['pickups']);
        $this->postJson("/api/v1/driver/orders/{$first->id}/deliver")->assertForbidden();
    }

    public function test_the_vehicle_is_unloaded_before_the_trip_ends(): void
    {
        $trip = $this->trip();
        [$pickup, $order] = [$this->pickup(), $this->order()];
        $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $trip->id, 'order_ids' => [$order->id], 'pickup_ids' => [$pickup->id]]);

        $unload = fn (array $items) => $this->postJson("/api/v1/driver/trips/{$trip->id}/unload", ['items' => $items]);
        $end = fn () => $this->postJson("/api/v1/driver/trips/{$trip->id}/end");
        Sanctum::actingAs($this->bilal->user);

        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 300])->assertOk();
        // Not while a customer is still waiting.
        $unload([['poultry_type' => 'broiler', 'quantity' => 300]])->assertUnprocessable();
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver")->assertOk();

        // More than is in the vehicle, or a type left out.
        $unload([['poultry_type' => 'broiler', 'quantity' => 250]])->assertUnprocessable();
        $unload([['poultry_type' => 'layer', 'quantity' => 0]])->assertUnprocessable();

        // 200 left, 196 unloaded: 4 kg are written down as a loss.
        $unload([['poultry_type' => 'broiler', 'quantity' => 196]])->assertOk();
        $stock = app(StockService::class);
        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(196.0, $stock->warehouseBalance(PoultryType::Broiler));

        $end()->assertOk();
        $this->assertSame([], $this->phone($this->bilal)['trips']);
        $this->assertNotNull($trip->fresh()->ended_at);
    }

    public function test_the_unload_and_end_steps_work_in_the_browser_for_driver_and_office(): void
    {
        $stock = app(StockService::class);
        $stock->adjustTo(PoultryType::Broiler, 100, 'Counted');
        [$his, $theirs] = [$this->trip(), $this->trip(driver: $this->hamza)];
        $stock->load(PoultryType::Broiler, 40, $his);
        $stock->load(PoultryType::Broiler, 60, $theirs);
        $items = fn (int $kg) => ['items' => [['poultry_type' => 'broiler', 'quantity' => $kg, 'unit' => 'kg']]];

        $this->post(route('assignments.empty', $theirs), $items(60))->assertSessionHasNoErrors();
        $this->post(route('assignments.end', $theirs));
        $this->assertNotNull($theirs->fresh()->ended_at);

        $this->actingAs($this->bilal->user);
        $this->post(route('driver.trips.unload', $theirs), $items(1))->assertForbidden();
        $this->post(route('driver.trips.unload', $his), $items(40))->assertRedirect(route('driver.index'));
        $this->post(route('driver.trips.end', $his))->assertRedirect(route('driver.index'));
        $this->assertNotNull($his->fresh()->ended_at);
        $this->assertSame(100.0, $stock->warehouseBalance(PoultryType::Broiler));
    }

    public function test_a_trip_ends_in_one_step_and_nothing_stays_on_the_vehicle(): void
    {
        $stock = app(StockService::class);
        $stock->adjustTo(PoultryType::Broiler, 100, 'Counted');
        [$his, $theirs] = [$this->trip(), $this->trip(driver: $this->hamza)];
        $stock->load(PoultryType::Broiler, 40, $his);
        $stock->load(PoultryType::Broiler, 60, $theirs);

        // The office says 58 kg came off: 58 go back to the warehouse, 2 are a loss.
        $this->post(route('assignments.end', $theirs), ['items' => [['poultry_type' => 'broiler', 'quantity' => 58, 'unit' => 'kg']]])->assertSessionHasNoErrors();
        $this->assertNotNull($theirs->fresh()->ended_at);
        $this->assertSame(0.0, $stock->tripBalance($theirs, PoultryType::Broiler));
        $this->assertSame(58.0, $stock->warehouseBalance(PoultryType::Broiler));

        // More than is in the vehicle is refused, and the trip stays open.
        $this->post(route('assignments.end', $his), ['items' => [['poultry_type' => 'broiler', 'quantity' => 90, 'unit' => 'kg']]]);
        $this->assertNull($his->fresh()->ended_at);

        // The driver just ends it: everything left comes back.
        Sanctum::actingAs($this->bilal->user);
        $this->postJson("/api/v1/driver/trips/{$his->id}/end")->assertOk();
        $this->assertNotNull($his->fresh()->ended_at);
        $this->assertSame(0.0, $stock->tripBalance($his, PoultryType::Broiler));
        $this->assertSame(98.0, $stock->warehouseBalance(PoultryType::Broiler));
    }

    public function test_what_was_delivered_beyond_the_vehicle_comes_from_the_warehouse_when_the_trip_ends(): void
    {
        $stock = app(StockService::class);
        $stock->adjustTo(PoultryType::Broiler, 500, 'Counted');
        $trip = $this->trip();
        $order = $this->order();
        $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $trip->id, 'order_ids' => [$order->id]]);

        // Nothing was collected or loaded: the order is delivered from warehouse birds.
        app(OrderService::class)->deliver($order->fresh());
        $short = $stock->tripBalance($trip, PoultryType::Broiler);
        $this->assertLessThan(0, $short);

        $this->post(route('assignments.end', $trip))->assertSessionHasNoErrors();

        $this->assertNotNull($trip->fresh()->ended_at);
        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(500.0 + $short, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertCount(0, $stock->unsettledTripStock());
    }

    public function test_the_office_ends_a_trip_and_takes_the_unfinished_work_back(): void
    {
        $trip = $this->trip();
        $order = $this->order();
        $this->post(route('assignments.give'), ['date' => self::TODAY, 'trip_id' => $trip->id, 'order_ids' => [$order->id]]);

        // An open delivery stops the trip from ending...
        $this->post(route('assignments.end', $trip));
        $this->assertNull($trip->fresh()->ended_at);

        // ...unless the office takes it back: it is free to give to another driver.
        $this->post(route('assignments.end', $trip), ['take_back' => 1])->assertSessionHasNoErrors();

        $this->assertNotNull($trip->fresh()->ended_at);
        $this->assertNull($order->fresh()->trip_id);
        $this->assertNull($order->fresh()->sent_at);
        $this->assertTrue($order->fresh()->status->isOpen());
    }

    public function test_orders_and_the_plan_can_be_given_to_a_driver_from_their_own_pages(): void
    {
        $order = $this->order();
        $pickup = $this->pickup();

        foreach ([route('orders.index'), route('purchase-plan.index')] as $page) {
            $this->get($page)->assertOk()->assertInertia(fn (Assert $p) => $p->has('drivers', 2)->has('vehicles', 1));
        }

        $this->post(route('orders.assign'), ['order_ids' => [$order->id], 'driver_id' => $this->bilal->id])->assertSessionHasErrors('vehicle_id');
        $this->post(route('orders.assign'), ['order_ids' => [$order->id], 'driver_id' => $this->bilal->id, 'vehicle_id' => $this->vehicle->id])->assertSessionHasNoErrors();

        $trip = Trip::sole();
        $this->assertSame($trip->id, $order->fresh()->trip_id);

        $this->post(route('purchase-plan.assign', $pickup->plan), ['driver_id' => $this->bilal->id])->assertSessionHasNoErrors();
        $this->assertSame($trip->id, $pickup->fresh()->trip_id);
    }
}
