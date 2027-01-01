<?php

namespace Tests\Feature\Api;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Payment;
use App\Models\SellingRate;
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
 * The driver has poultry nobody ordered and sells it on the way.
 */
class DriverSaleTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Trip $trip;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->role(UserRole::Driver)->create();
        $this->trip = Trip::factory()->create(['driver_id' => Driver::factory()->create(['user_id' => $this->user->id])->id]);
        $this->setSellingRates();
        Sanctum::actingAs($this->user);
    }

    /** @param  array<string, mixed>  $data */
    private function sale(array $data = []): array
    {
        return [
            'trip_id' => $this->trip->id,
            'client_ref' => 'phone-1',
            'items' => [['poultry_type' => 'breeder', 'quantity' => 40, 'unit' => 'kg']],
            'amount_collected' => 10000,
            'method' => 'cash',
            ...$data,
        ];
    }

    private function order(float $quantity = 20): Order
    {
        $orders = app(OrderService::class);
        $order = $orders->create(Customer::factory()->create(), today()->toDateString(), [['poultry_type' => PoultryType::Breeder, 'quantity' => $quantity]]);
        $orders->assign([$order], $this->trip);

        return $order->fresh();
    }

    public function test_a_pickup_nobody_ordered_reaches_the_driver_and_is_sold_to_a_random_customer(): void
    {
        $plans = app(PurchasePlanService::class);
        $pickup = $plans->addItem($plans->forDate(today()->toDateString()), Vendor::factory()->create(), PoultryType::Breeder, 100, 400);
        $plans->assign($pickup, $this->trip);

        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonCount(1, 'data.pickups')
            ->assertJsonCount(0, 'data.deliveries')
            ->assertJsonPath('data.pickups.0.quantity', 100);
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'breeder', 'quantity' => 100])->assertOk();

        $data = $this->sale(['customer' => ['name' => 'Roadside Hotel', 'phone' => '0300 7654321']]);

        $this->postJson('/api/v1/driver/orders', $data)
            ->assertCreated()
            ->assertJsonPath('data.status', 'delivered')
            ->assertJsonPath('data.source', 'driver')
            ->assertJsonPath('data.total_amount', 18000)
            ->assertJsonPath('data.outstanding', 8000);

        // The answer got lost and the phone sends it again: still one sale.
        $this->postJson('/api/v1/driver/orders', $data)->assertCreated();

        $this->assertSame(1, Order::count());
        $this->assertSame(10000.0, (float) Payment::sole()->amount);
        $this->assertTrue(Customer::sole()->is_random);
        $this->assertSame('923007654321', Customer::sole()->phone);
        $this->assertSame(60.0, app(StockService::class)->tripBalance($this->trip, PoultryType::Breeder));

        // They buy again: known by the number.
        $this->postJson('/api/v1/driver/orders', [...$data, 'client_ref' => 'phone-2'])->assertCreated();
        $this->assertSame(1, Customer::count());
    }

    public function test_a_regular_customer_is_chosen_from_the_list_and_comes_before_the_stops_still_to_do(): void
    {
        $this->fillVehicle($this->trip, PoultryType::Breeder, 100);
        $waiting = $this->order();
        $regular = Customer::factory()->create(['breeder_discount' => 50]);
        Customer::factory()->create(['is_random' => true]);

        $list = $this->getJson("/api/v1/driver/trips/{$this->trip->id}/customers")->assertOk()->assertJsonCount(2, 'data.customers')
            ->assertJsonPath('data.rates.breeder', 450)->json('data.customers');
        $this->assertSame($waiting->id, collect($list)->firstWhere('id', $waiting->customer_id)['open_order_id']);
        $this->assertNull(collect($list)->firstWhere('id', $regular->id)['order_today']);

        $this->postJson('/api/v1/driver/orders', $this->sale(['customer_id' => $regular->id]))
            ->assertCreated()
            ->assertJsonPath('data.total_amount', 16000) // 40 x (450 - 50)
            ->assertJsonPath('data.stop_number', 1);

        $this->assertSame(2, $waiting->fresh()->stop_number);
        $this->assertTrue($waiting->fresh()->status->isOpen());
    }

    public function test_it_stays_on_this_trip_and_works_without_todays_rate(): void
    {
        $this->fillVehicle($this->trip, PoultryType::Breeder, 100);
        $other = Trip::factory()->create();
        $regular = Customer::factory()->create(['usual_driver_id' => $other->driver_id]);
        SellingRate::query()->delete();

        $this->postJson('/api/v1/driver/orders', $this->sale(['customer_id' => $regular->id]))->assertUnprocessable();

        $this->postJson('/api/v1/driver/orders', $this->sale([
            'customer_id' => $regular->id,
            'items' => [['poultry_type' => 'breeder', 'quantity' => 40, 'unit' => 'kg', 'rate' => 500]],
        ]))->assertCreated()->assertJsonPath('data.total_amount', 20000);

        $this->assertSame($this->trip->id, Order::sole()->trip_id);
    }

    public function test_a_refused_sale_leaves_nothing_behind(): void
    {
        $this->fillVehicle($this->trip, PoultryType::Breeder, 30);
        $new = ['name' => 'Hotel', 'phone' => '03007654321'];

        // More than is in the vehicle.
        $this->postJson('/api/v1/driver/orders', $this->sale(['customer' => $new]))->assertUnprocessable();
        // No number.
        $this->postJson('/api/v1/driver/orders', $this->sale(['customer' => ['name' => 'Hotel']]))->assertJsonValidationErrors('customer.phone');
        $this->assertSame(0, Customer::count());

        // The number of a regular customer: the bill must not go to them by a typing mistake.
        Customer::factory()->create(['phone' => '923007654321']);
        $this->postJson('/api/v1/driver/orders', $this->sale([
            'customer' => $new,
            'items' => [['poultry_type' => 'breeder', 'quantity' => 10]],
        ]))->assertJsonValidationErrors('customer.phone');

        // Another driver's trip.
        $this->postJson('/api/v1/driver/orders', $this->sale(['trip_id' => Trip::factory()->create()->id, 'customer' => $new]))->assertForbidden();
        $this->assertSame(0, Order::count());
    }

    public function test_the_driver_changes_an_order_when_the_customer_wants_more_or_another_type(): void
    {
        $order = $this->order();
        $item = $order->items()->sole();
        $item->update(['rate' => 430, 'discount' => 10]);
        app(OrderService::class)->setBill($order, 5000);

        $this->putJson("/api/v1/driver/orders/{$order->id}", ['items' => [
            ['id' => $item->id, 'poultry_type' => 'breeder', 'quantity' => 50],
            ['poultry_type' => 'layer', 'quantity' => 10],
        ]])
            ->assertOk()
            ->assertJsonCount(2, 'data.items')
            ->assertJsonPath('data.items.0.rate', 430)
            ->assertJsonPath('data.items.0.discount', 10)
            ->assertJsonPath('data.items.1.rate', 400)
            ->assertJsonPath('data.manual_amount', null)
            ->assertJsonPath('data.estimated_amount', 25000); // 50 x 420 + 10 x 400

        $this->assertSame($this->trip->id, $order->fresh()->trip_id);

        $order->update(['trip_id' => Trip::factory()->create()->id]);
        $this->putJson("/api/v1/driver/orders/{$order->id}", ['items' => [['poultry_type' => 'layer', 'quantity' => 1]]])->assertForbidden();
    }

    public function test_the_office_makes_a_random_customer_regular(): void
    {
        $customer = Customer::factory()->create(['is_random' => true]);
        Order::factory()->create(['customer_id' => $customer->id, 'delivery_date' => today()->subDay()->toDateString(), 'status' => OrderStatus::Delivered]);
        $office = User::factory()->role(UserRole::Admin)->create();

        // Not part of the daily routine: yesterday's order is not copied.
        $this->assertSame(0, app(OrderService::class)->copyLastDay(today()->toDateString()));

        $form = ['name' => $customer->name, 'phone' => $customer->phone];
        $this->actingAs($office)->put(route('customers.update', $customer), $form);
        $this->assertTrue($customer->fresh()->is_random);

        $this->actingAs($office)->put(route('customers.update', $customer), [...$form, 'is_random' => '0', 'route_position' => 1]);
        $this->assertFalse($customer->fresh()->is_random);
        $this->assertSame(1, $customer->fresh()->route_position);
    }
}
