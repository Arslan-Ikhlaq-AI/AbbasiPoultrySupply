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

    /** A confirmed plan with one pickup on the driver's trip. */
    private function pickup(bool $sent = true): PurchasePlanItem
    {
        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate(today()->toDateString());
        $item = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 400, 520, $this->trip);
        $plans->confirm($plan);

        if ($sent) {
            $plans->send($plan);
        }

        return $item;
    }

    private function order(bool $sent = true, ?Trip $trip = null): Order
    {
        $orders = app(OrderService::class);
        $order = $orders->create(Customer::factory()->create(), today()->toDateString(), [
            ['poultry_type' => PoultryType::Broiler, 'quantity' => 200, 'rate' => 560],
        ]);
        $orders->assign([$order], $trip ?? $this->trip);

        if ($sent) {
            $orders->send([$order->fresh()]);
        }

        return $order->fresh();
    }

    public function test_a_vendor_added_after_sending_reaches_the_driver_only_when_sent(): void
    {
        $first = $this->pickup();
        $plans = app(PurchasePlanService::class);
        $plan = $first->plan;
        Sanctum::actingAs($this->user);

        $late = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Layer, 300, 25, $this->trip);

        // Not on the phone yet, and the driver cannot collect it.
        $this->getJson('/api/v1/driver/tasks')->assertJsonCount(1, 'data.pickups')->assertJsonPath('data.pickups.0.id', $first->id);
        $this->postJson("/api/v1/driver/pickups/{$late->id}/collect", ['poultry_type' => 'layer', 'quantity' => 300])->assertForbidden();

        $plans->send($plan->fresh());

        $this->getJson('/api/v1/driver/tasks')->assertJsonCount(2, 'data.pickups');
        $this->assertNotNull($late->fresh()->sent_at);
    }

    public function test_the_driver_only_sees_tasks_that_were_sent_to_them(): void
    {
        $this->pickup(sent: false);
        $hidden = $this->order(sent: false);
        Sanctum::actingAs($this->user);

        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonPath('data.trip.id', $this->trip->id)
            ->assertJsonCount(0, 'data.pickups')
            ->assertJsonCount(0, 'data.deliveries');

        app(PurchasePlanService::class)->send(app(PurchasePlanService::class)->forDate(today()->toDateString()));
        app(OrderService::class)->send([$hidden]);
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

    public function test_a_driver_cannot_touch_another_drivers_tasks_or_unsent_ones(): void
    {
        $others = $this->order(trip: Trip::factory()->create());
        $unsent = $this->order(sent: false);
        $pickup = $this->pickup(sent: false);
        Sanctum::actingAs($this->user);

        $this->postJson("/api/v1/driver/orders/{$others->id}/deliver", [])->assertForbidden();
        $this->postJson("/api/v1/driver/orders/{$unsent->id}/start")->assertForbidden();
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 100])->assertForbidden();

        $this->assertSame(PickupStatus::Pending, $pickup->fresh()->status);
    }
}
