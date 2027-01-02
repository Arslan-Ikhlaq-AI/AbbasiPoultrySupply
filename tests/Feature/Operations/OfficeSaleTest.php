<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Trip;
use App\Models\User;
use App\Services\OrderService;
use App\Services\StockService;
use App\Services\TripService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Somebody buys from a vehicle on the way and the office types it in (the
 * driver has no app, or the system runs on the office computer only). The same
 * sale the driver's app makes: delivered at once, with the money received.
 */
class OfficeSaleTest extends TestCase
{
    use RefreshDatabase;

    private Trip $trip;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->role(UserRole::Manager)->create());
        $this->trip = Trip::factory()->create();
        $this->setSellingRates();
        $this->fillVehicle($this->trip, PoultryType::Breeder, 100);
    }

    /** @param  array<string, mixed>  $data */
    private function sale(array $data = []): array
    {
        return [
            'trip_id' => $this->trip->id,
            'client_ref' => 'office-1',
            'items' => [['poultry_type' => 'breeder', 'quantity' => 40, 'unit' => 'kg']],
            'amount_collected' => 10000,
            'method' => 'cash',
            ...$data,
        ];
    }

    public function test_the_office_sees_the_customers_and_rates_for_a_sale(): void
    {
        $regular = Customer::factory()->create(['name' => 'City Hotel']);

        $this->getJson("/assignments/{$this->trip->id}/sales")
            ->assertOk()
            ->assertJsonPath('customers.0.id', $regular->id)
            ->assertJsonPath('customers.0.order_today', null)
            ->assertJsonPath('rates.breeder', 450);
    }

    public function test_a_sale_to_a_new_customer_is_delivered_and_paid_at_once(): void
    {
        $data = $this->sale(['customer' => ['name' => 'Roadside Hotel', 'phone' => '0300 7654321']]);

        $this->from('/assignments')->post("/assignments/{$this->trip->id}/sales", $data)->assertRedirect('/assignments');

        $order = Order::query()->sole();
        $this->assertSame(OrderStatus::Delivered, $order->status);
        $this->assertSame('driver', $order->source);
        $this->assertSame($this->trip->id, $order->trip_id);
        $this->assertSame('18000.00', $order->total_amount); // 40 kg x 450
        $this->assertSame(8000.0, $order->outstanding());
        $this->assertSame(10000.0, (float) Payment::query()->sole()->amount);
        $this->assertTrue(Customer::query()->sole()->is_random);
        $this->assertSame(60.0, app(StockService::class)->tripBalance($this->trip, PoultryType::Breeder));

        // Save pressed twice: still one sale.
        $this->post("/assignments/{$this->trip->id}/sales", $data);
        $this->assertSame(1, Order::count());
    }

    public function test_a_sale_to_a_regular_customer_at_a_typed_rate(): void
    {
        $regular = Customer::factory()->create();

        $this->post("/assignments/{$this->trip->id}/sales", $this->sale([
            'customer_id' => $regular->id,
            'items' => [['poultry_type' => 'breeder', 'quantity' => 20, 'unit' => 'kg', 'rate' => 500]],
            'amount_collected' => 0,
        ]))->assertSessionHasNoErrors();

        $order = Order::query()->sole();
        $this->assertSame($regular->id, $order->customer_id);
        $this->assertSame('10000.00', $order->total_amount); // 20 kg x 500
        $this->assertSame(0, Payment::count());
        $this->assertFalse($regular->fresh()->is_random);
    }

    public function test_only_what_is_on_the_vehicle_can_be_sold(): void
    {
        $this->post("/assignments/{$this->trip->id}/sales", $this->sale([
            'customer' => ['name' => 'Hotel', 'phone' => '0300 7654321'],
            'items' => [['poultry_type' => 'breeder', 'quantity' => 500, 'unit' => 'kg']],
        ]));

        $this->assertSame(0, Order::count());
        $this->assertSame(0, Customer::count());

        $this->post("/assignments/{$this->trip->id}/sales", $this->sale(['customer' => ['name' => 'Hotel']]))->assertSessionHasErrors('customer.phone');
    }

    public function test_nothing_is_sold_from_a_trip_that_has_ended(): void
    {
        $order = app(OrderService::class)->create(Customer::factory()->create(), today()->toDateString(), [['poultry_type' => PoultryType::Breeder, 'quantity' => 100]]);
        app(OrderService::class)->assign([$order], $this->trip);
        app(OrderService::class)->deliver($order->fresh());
        app(TripService::class)->end($this->trip->fresh());

        $this->post("/assignments/{$this->trip->id}/sales", $this->sale(['customer' => ['name' => 'Hotel', 'phone' => '0300 7654321']]));

        $this->assertSame(1, Order::count());
    }

    public function test_the_accountant_cannot_sell_from_a_vehicle(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create())
            ->post("/assignments/{$this->trip->id}/sales", $this->sale(['customer' => ['name' => 'Hotel', 'phone' => '0300 7654321']]))
            ->assertForbidden();
    }
}
