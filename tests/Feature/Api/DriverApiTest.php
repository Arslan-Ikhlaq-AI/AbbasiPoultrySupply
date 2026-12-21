<?php

namespace Tests\Feature\Api;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * What the driver's mobile app does, end to end.
 */
class DriverApiTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Trip $trip;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->role(UserRole::Driver)->create();
        $driver = Driver::factory()->create(['user_id' => $this->user->id]);
        $this->trip = Trip::factory()->create(['driver_id' => $driver->id]);
        $this->setSellingRates();
    }

    /**
     * One pickup on the driver's trip. With a rate it is on the driver's phone
     * at once; without one it waits until the office types the rate.
     */
    private function pickup(bool $rated = true): PurchasePlanItem
    {
        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate(today()->toDateString());

        return $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 400, $rated ? 520 : null, $this->trip);
    }

    /**
     * One order given to the driver, so it is on their phone at once. An order
     * that still needs checking (website, unknown WhatsApp number) waits.
     */
    private function order(bool $checked = true, ?Trip $trip = null): Order
    {
        $orders = app(OrderService::class);
        $order = $orders->create(
            Customer::factory()->create(),
            today()->toDateString(),
            [['poultry_type' => PoultryType::Broiler, 'quantity' => 200, 'rate' => 560]],
            status: $checked ? OrderStatus::Pending : OrderStatus::NeedsConfirmation,
        );
        $orders->assign([$order], $trip ?? $this->trip);

        return $order->fresh();
    }

    public function test_a_vendor_added_later_reaches_the_driver_at_once(): void
    {
        $first = $this->pickup();
        $plans = app(PurchasePlanService::class);
        $plan = $first->plan;
        Sanctum::actingAs($this->user);

        $this->getJson('/api/v1/driver/tasks')->assertJsonCount(1, 'data.pickups')->assertJsonPath('data.pickups.0.id', $first->id);

        // Given to the driver with a rate: on the phone straight away, nothing to send.
        $late = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Layer, 300, 25, $this->trip);

        $this->getJson('/api/v1/driver/tasks')->assertJsonCount(2, 'data.pickups');
        $this->assertNotNull($late->fresh()->sent_at);

        // Without a rate it waits, and the driver cannot collect it.
        $noRate = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Breeder, 100, null, $this->trip);

        $this->assertNull($noRate->fresh()->sent_at);
        $this->getJson('/api/v1/driver/tasks')->assertJsonCount(2, 'data.pickups');
        $this->postJson("/api/v1/driver/pickups/{$noRate->id}/collect", ['poultry_type' => 'breeder', 'quantity' => 100])->assertForbidden();

        // The rate is typed in: now it is on the phone as well.
        $plans->updateItem($noRate->fresh(), 100, 410);

        $this->getJson('/api/v1/driver/tasks')->assertJsonCount(3, 'data.pickups');
    }

    public function test_the_driver_only_sees_work_that_is_ready(): void
    {
        $pickup = $this->pickup(rated: false);
        $hidden = $this->order(checked: false);
        Sanctum::actingAs($this->user);

        // A pickup without a rate and an order that still needs checking wait.
        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonPath('data.trip.id', $this->trip->id)
            ->assertJsonCount(0, 'data.pickups')
            ->assertJsonCount(0, 'data.deliveries');

        app(PurchasePlanService::class)->updateItem($pickup, 400, 520);
        app(OrderService::class)->confirm($hidden);
        $this->order(trip: Trip::factory()->create()); // another driver's order

        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonCount(1, 'data.pickups')
            ->assertJsonCount(1, 'data.deliveries')
            ->assertJsonPath('data.pickups.0.quantity', 400)
            ->assertJsonPath('data.deliveries.0.customer.name', $hidden->customer->name)
            ->assertJsonPath('data.summary.deliveries_total', 1);
    }

    public function test_a_driver_without_a_vehicle_gets_an_empty_list(): void
    {
        Sanctum::actingAs(User::factory()->role(UserRole::Driver)->create());

        $this->getJson('/api/v1/driver/tasks')->assertOk()->assertJsonPath('data.trip', null);
    }

    public function test_the_driver_collects_delivers_takes_cash_and_returns_stock(): void
    {
        $pickup = $this->pickup();
        $order = $this->order();
        Sanctum::actingAs($this->user);

        // Collected 10 maund = 400 kg.
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 10, 'unit' => 'maund'])
            ->assertOk()
            ->assertJsonPath('data.status', 'collected')
            ->assertJsonPath('data.collected_quantity', 400);

        $this->assertSame(OrderStatus::Collected, $order->fresh()->status);

        $this->postJson("/api/v1/driver/orders/{$order->id}/start")->assertOk()->assertJsonPath('data.status', 'in_transit');

        $item = $order->items()->sole();
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $item->id, 'delivered_quantity' => 198]],
            'amount_collected' => 50000,
            'method' => 'cash',
        ])
            ->assertOk()
            ->assertJsonPath('data.status', 'delivered') // 198 of 200 kg is within the weighing tolerance
            ->assertJsonPath('data.total_amount', 110880)
            ->assertJsonPath('data.outstanding', 60880)
            ->assertJsonPath('data.payment_status', 'partial');

        $payment = Payment::sole();
        $this->assertSame('delivery', $payment->source->value);
        $this->assertSame($this->user->id, $payment->collected_by);

        // 400 collected - 198 delivered = 202 kg left; the driver brings back 200.
        $this->postJson('/api/v1/driver/returns', ['poultry_type' => 'broiler', 'quantity' => 200])->assertCreated();

        $stock = app(StockService::class);
        $this->assertSame(200.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(2.0, $stock->tripBalance($this->trip, PoultryType::Broiler));
    }

    public function test_the_driver_sees_what_is_left_on_the_vehicle_after_every_order(): void
    {
        $orders = app(OrderService::class);
        $stock = app(StockService::class);
        $pickup = $this->pickup(); // 400 kg of broiler from the vendor

        [$first, $second] = collect([
            [['poultry_type' => PoultryType::Broiler, 'quantity' => 10, 'rate' => 560], ['poultry_type' => PoultryType::Layer, 'quantity' => 5, 'rate' => 400]],
            [['poultry_type' => PoultryType::Breeder, 'quantity' => 10, 'rate' => 450]],
        ])->map(function (array $items) use ($orders) {
            $order = $orders->create(Customer::factory()->create(), today()->toDateString(), $items);
            $orders->assign([$order], $this->trip);

            return $order->fresh();
        })->all();

        Sanctum::actingAs($this->user);

        // Nothing on the vehicle yet, but the work ahead is known.
        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonCount(3, 'data.vehicle_stock.types')
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 0)
            ->assertJsonPath('data.vehicle_stock.types.0.to_collect', 400)
            ->assertJsonPath('data.vehicle_stock.types.0.to_deliver', 10)
            ->assertJsonPath('data.vehicle_stock.steps', []);

        // From the vendor and from the warehouse: both are on the trip.
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 400])->assertOk();
        foreach ([[PoultryType::Broiler, 100], [PoultryType::Breeder, 50], [PoultryType::Layer, 20]] as [$type, $quantity]) {
            $stock->adjustTo($type, $quantity, 'Counted');
            $stock->load($type, $quantity, $this->trip);
        }

        $this->postJson("/api/v1/driver/orders/{$first->id}/deliver")->assertOk();

        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.collected', 400)
            ->assertJsonPath('data.vehicle_stock.types.0.loaded', 100)
            ->assertJsonPath('data.vehicle_stock.types.0.delivered', 10)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 490)
            ->assertJsonPath('data.vehicle_stock.types.0.to_collect', 0)
            ->assertJsonPath('data.vehicle_stock.types.0.to_deliver', 0)
            ->assertJsonPath('data.vehicle_stock.types.1.on_vehicle', 50)
            ->assertJsonPath('data.vehicle_stock.types.1.to_deliver', 10)
            ->assertJsonPath('data.vehicle_stock.types.2.on_vehicle', 15);

        $this->postJson("/api/v1/driver/orders/{$second->id}/deliver")->assertOk();
        $this->postJson('/api/v1/driver/returns', ['poultry_type' => 'layer', 'quantity' => 15])->assertCreated();

        // 1 collection, 3 loads, 2 orders (both types of the first one together), 1 return.
        $left = fn (float $broiler, float $breeder, float $layer) => [
            ['poultry_type' => 'broiler', 'quantity' => $broiler],
            ['poultry_type' => 'breeder', 'quantity' => $breeder],
            ['poultry_type' => 'layer', 'quantity' => $layer],
        ];

        $steps = $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.2.returned', 15)
            ->assertJsonPath('data.vehicle_stock.types.2.on_vehicle', 0)
            ->json('data.vehicle_stock.steps');

        $this->assertSame(['collected', 'loaded', 'loaded', 'loaded', 'delivered', 'delivered', 'returned'], array_column($steps, 'kind'));
        $this->assertSame($first->customer->name, $steps[4]['name']);
        $this->assertEquals([['poultry_type' => 'broiler', 'quantity' => -10, 'weight' => 9.5], ['poultry_type' => 'layer', 'quantity' => -5, 'weight' => 5]], $steps[4]['changes']);
        $this->assertEquals($left(490, 50, 15), $steps[4]['left']);
        $this->assertEquals($left(490, 40, 15), $steps[5]['left']);
        $this->assertEquals($left(490, 40, 0), $steps[6]['left']);
    }

    public function test_the_vehicle_stock_follows_a_handover_and_shows_a_shortage(): void
    {
        $stock = app(StockService::class);
        $next = Trip::factory()->create(['vehicle_id' => $this->trip->vehicle_id, 'shift' => 2]);

        $stock->adjustTo(PoultryType::Breeder, 30, 'Counted');
        $stock->load(PoultryType::Breeder, 30, $this->trip);
        $stock->handOver($this->trip, $next, PoultryType::Breeder);

        // Delivered without being collected or loaded: below zero, not hidden.
        app(OrderService::class)->deliver($this->order());

        Sanctum::actingAs($this->user);
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', -200)
            ->assertJsonPath('data.vehicle_stock.types.1.handed_over', 30)
            ->assertJsonPath('data.vehicle_stock.types.1.on_vehicle', 0)
            ->assertJsonPath('data.vehicle_stock.steps.1.kind', 'handed_over');

        $user = User::factory()->role(UserRole::Driver)->create();
        $next->driver->update(['user_id' => $user->id]);
        Sanctum::actingAs($user);
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.1.taken_over', 30)
            ->assertJsonPath('data.vehicle_stock.types.1.on_vehicle', 30)
            ->assertJsonPath('data.vehicle_stock.steps.0.kind', 'taken_over');
    }

    public function test_a_failed_delivery_needs_a_reason(): void
    {
        $order = $this->order();
        Sanctum::actingAs($this->user);

        $this->postJson("/api/v1/driver/orders/{$order->id}/fail", [])->assertJsonValidationErrors('reason');
        $this->postJson("/api/v1/driver/orders/{$order->id}/fail", ['reason' => 'Shop closed'])
            ->assertOk()
            ->assertJsonPath('data.status', 'failed');

        // A finished order cannot be delivered afterwards.
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [])->assertUnprocessable();
    }

    public function test_a_driver_cannot_touch_another_drivers_tasks_or_ones_not_ready(): void
    {
        $others = $this->order(trip: Trip::factory()->create());
        $unsent = $this->order(checked: false);
        $pickup = $this->pickup(rated: false);
        Sanctum::actingAs($this->user);

        $this->postJson("/api/v1/driver/orders/{$others->id}/deliver", [])->assertForbidden();
        $this->postJson("/api/v1/driver/orders/{$unsent->id}/start")->assertForbidden();
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 100])->assertForbidden();

        $this->assertSame(PickupStatus::Pending, $pickup->fresh()->status);
    }
}
