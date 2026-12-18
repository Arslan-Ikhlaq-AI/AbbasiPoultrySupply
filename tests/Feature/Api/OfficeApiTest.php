<?php

namespace Tests\Feature\Api;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Vendor;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The office side of the API: the same day the web app runs, through JSON.
 */
class OfficeApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Sanctum::actingAs(User::factory()->create());
    }

    public function test_vendors_can_be_managed(): void
    {
        $id = $this->postJson('/api/v1/vendors', ['name' => 'Al-Noor Farm', 'kind' => 'broker', 'phone' => '0300 1110001'])
            ->assertCreated()
            ->assertJsonPath('data.kind', 'broker')
            ->assertJsonPath('data.phone', '923001110001')
            ->json('data.id');

        $this->putJson("/api/v1/vendors/{$id}", ['name' => 'Al-Noor Poultry', 'phone' => '0300 1110001', 'is_active' => true])
            ->assertOk()
            ->assertJsonPath('data.name', 'Al-Noor Poultry');

        $this->postJson('/api/v1/vendors', ['name' => 'Copy', 'phone' => '0300 1110001'])->assertJsonValidationErrors('phone');
        $this->getJson('/api/v1/vendors')->assertOk()->assertJsonCount(1, 'data');
        $this->deleteJson("/api/v1/vendors/{$id}")->assertNoContent();
    }

    public function test_rates_are_saved_per_type_and_a_maund_rate_is_stored_per_kg(): void
    {
        $vendor = Vendor::factory()->create();
        $other = Vendor::factory()->create();
        $today = today()->toDateString();

        $this->postJson('/api/v1/rates', ['vendor_id' => $vendor->id, 'rate_date' => $today, 'poultry_type' => 'broiler', 'rate' => 20800, 'rate_unit' => 'maund'])
            ->assertCreated()
            ->assertJsonPath('data.rate', 520)
            ->assertJsonPath('data.rate_per_maund', 20800);

        $this->postJson('/api/v1/rates', ['vendor_id' => $vendor->id, 'rate_date' => $today, 'poultry_type' => 'layer', 'rate' => 350])->assertCreated();
        $this->postJson('/api/v1/rates', ['vendor_id' => $other->id, 'rate_date' => $today, 'poultry_type' => 'broiler', 'rate' => 515])->assertCreated();

        // Maund only makes sense for broiler.
        $this->postJson('/api/v1/rates', ['vendor_id' => $vendor->id, 'rate_date' => $today, 'poultry_type' => 'breeder', 'rate' => 400, 'rate_unit' => 'maund'])
            ->assertJsonValidationErrors('rate_unit');

        $this->getJson('/api/v1/rates/compare')
            ->assertOk()
            ->assertJsonPath('data.types.0.poultry_type', 'broiler')
            ->assertJsonPath('data.types.0.lowest', 515)
            ->assertJsonPath('data.types.0.rates.0.vendor.id', $other->id)
            ->assertJsonCount(0, 'data.types.1.rates');

        $rate = DailyRate::where('vendor_id', $other->id)->sole();
        $this->postJson("/api/v1/rates/{$rate->id}/select")->assertOk()->assertJsonPath('data.is_selected', true);
        $this->getJson('/api/v1/rates/history?days=7&type=broiler')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_a_purchase_plan_can_be_built_split_confirmed_and_sent(): void
    {
        $today = today()->toDateString();
        $a = Vendor::factory()->create();
        $b = Vendor::factory()->create();
        DailyRate::factory()->for($a)->create(['rate_date' => $today, 'rate' => 520]);
        $trip = Trip::factory()->create();

        // 500 kg of broiler: 300 from one vendor, 5 maund (200 kg) from another.
        $first = $this->postJson("/api/v1/purchase-plans/{$today}/items", ['vendor_id' => $a->id, 'poultry_type' => 'broiler', 'quantity' => 300])
            ->assertCreated()
            ->assertJsonPath('data.rate', 520) // taken from the vendor's rate for the day
            ->json('data.id');

        // With a driver and a rate it is on the driver's phone at once.
        $second = $this->postJson("/api/v1/purchase-plans/{$today}/items", ['vendor_id' => $b->id, 'poultry_type' => 'broiler', 'quantity' => 5, 'unit' => 'maund', 'rate' => 525, 'trip_id' => $trip->id])
            ->assertCreated()
            ->assertJsonPath('data.quantity', 200)
            ->json('data');
        $this->assertNotNull($second['sent_at']);
        $this->getJson("/api/v1/purchase-plans/{$today}")->assertOk()->assertJsonPath('data.status', 'confirmed');

        // The old confirm and send calls still answer, for systems that use them.
        $this->postJson("/api/v1/purchase-plans/{$today}/confirm")->assertOk()->assertJsonPath('data.status', 'confirmed');

        // One pickup still has no driver: "send" says so. Giving it a driver sends it.
        $this->postJson("/api/v1/purchase-plans/{$today}/send")->assertUnprocessable();
        $given = $this->postJson("/api/v1/purchase-plan-items/{$first}/assign", ['trip_id' => $trip->id])->assertOk()->json('data');
        $this->assertNotNull($given['sent_at']);
        $this->postJson("/api/v1/purchase-plans/{$today}/send")->assertOk()->assertJsonCount(2, 'data.items');

        $this->postJson("/api/v1/purchase-plan-items/{$first}/collect", ['poultry_type' => 'broiler', 'quantity' => 295])
            ->assertOk()
            ->assertJsonPath('data.collected_quantity', 295);

        $this->getJson("/api/v1/vendors/{$a->id}/ledger")->assertOk()->assertJsonPath('data.balance', 153400);
        $this->postJson("/api/v1/vendors/{$a->id}/payments", ['amount' => 100000])->assertCreated()->assertJsonPath('data.balance', 53400);

        $this->postJson("/api/v1/purchase-plan-items/{$first}/undo")->assertOk()->assertJsonPath('data.status', 'pending');
        $this->getJson("/api/v1/purchase-plans/{$today}")->assertOk()->assertJsonPath('data.date', $today);
    }

    public function test_orders_go_from_created_to_delivered_and_paid(): void
    {
        $today = today()->toDateString();
        $customer = $this->postJson('/api/v1/customers', ['name' => 'City Broast', 'phone' => '0301 2223334', 'area' => 'Johar Town'])
            ->assertCreated()
            ->json('data');

        $this->postJson('/api/v1/selling-rates', ['rate_date' => $today, 'poultry_type' => 'broiler', 'rate' => 560])->assertCreated();
        $this->postJson('/api/v1/selling-rates', ['rate_date' => $today, 'poultry_type' => 'layer', 'rate' => 400])->assertCreated();

        $order = $this->postJson('/api/v1/orders', [
            'customer_id' => $customer['id'],
            'delivery_date' => $today,
            'items' => [
                ['poultry_type' => 'broiler', 'quantity' => 2, 'unit' => 'maund'],
                ['poultry_type' => 'layer', 'quantity' => 30, 'rate' => 400],
            ],
        ])
            ->assertCreated()
            ->assertJsonPath('data.items.0.quantity', 80)
            ->assertJsonPath('data.items.0.rate', 560) // today's selling rate
            ->assertJsonPath('data.estimated_amount', 56800)
            ->json('data');

        // A breeder cannot be ordered in pieces.
        $this->postJson('/api/v1/orders', [
            'customer_id' => $customer['id'], 'delivery_date' => $today,
            'items' => [['poultry_type' => 'breeder', 'quantity' => 5, 'unit' => 'piece']],
        ])->assertJsonValidationErrors('items.0.unit');

        $trip = $this->postJson('/api/v1/trips', [
            'trip_date' => $today,
            'driver_id' => Driver::factory()->create()->id,
            'vehicle_id' => Vehicle::factory()->create()->id,
        ])->assertCreated()->json('data');

        // Given to a driver: on their phone at once. The old "send" call still answers.
        $this->postJson('/api/v1/orders/assign', ['order_ids' => [$order['id']], 'trip_id' => $trip['id']])->assertOk()->assertJsonPath('assigned', 1);
        $this->assertNotNull($this->getJson("/api/v1/orders/{$order['id']}")->assertOk()->json('data.sent_at'));
        $this->postJson('/api/v1/orders/send', ['order_ids' => [$order['id']]])->assertOk()->assertJsonPath('sent', 1);
        $this->postJson("/api/v1/trips/{$trip['id']}/send")->assertOk()->assertJsonPath('waiting_pickups', 0);
        $this->getJson("/api/v1/trips/{$trip['id']}")->assertOk()->assertJsonCount(1, 'data.orders');

        $this->postJson("/api/v1/orders/{$order['id']}/deliver", [
            'items' => [
                ['id' => $order['items'][0]['id'], 'delivered_quantity' => 80],
                ['id' => $order['items'][1]['id'], 'delivered_quantity' => 20],
            ],
        ])->assertOk()->assertJsonPath('data.status', 'partially_delivered')->assertJsonPath('data.total_amount', 52800);

        $this->getJson('/api/v1/payments/outstanding')
            ->assertOk()
            ->assertJsonPath('total_outstanding', 52800)
            ->assertJsonPath('data.0.deliveries.0.outstanding', 52800);

        $this->postJson('/api/v1/payments', ['customer_id' => $customer['id'], 'amount' => 30000, 'order_id' => $order['id']])
            ->assertCreated()
            ->assertJsonPath('customer_balance', 22800)
            ->assertJsonPath('data.0.balance_after', 22800);

        $this->getJson("/api/v1/orders?date={$today}&unpaid=1")->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/customers/{$customer['id']}/payments")->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/reports/delivery-settlement?from={$today}&to={$today}")
            ->assertOk()
            ->assertJsonPath('data.totals.total_amount', 52800)
            ->assertJsonPath('data.totals.outstanding_now', 22800);
    }

    public function test_a_driver_drives_once_per_day_but_a_vehicle_can_be_shared_in_shifts(): void
    {
        $today = today()->toDateString();
        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create();

        $this->postJson('/api/v1/trips', ['trip_date' => $today, 'driver_id' => $driver->id, 'vehicle_id' => $vehicle->id])->assertCreated();

        $this->postJson('/api/v1/trips', ['trip_date' => $today, 'driver_id' => $driver->id, 'vehicle_id' => Vehicle::factory()->create()->id])
            ->assertUnprocessable()
            ->assertJsonPath('message', "{$driver->name} already has a trip for this day.");

        // A second driver takes the same vehicle over later in the day.
        $this->postJson('/api/v1/trips', ['trip_date' => $today, 'driver_id' => Driver::factory()->create()->id, 'vehicle_id' => $vehicle->id])
            ->assertCreated()
            ->assertJsonPath('data.shift', 2)
            ->assertJsonPath('data.shift_count', 2);

        $this->getJson('/api/v1/trips')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_bulk_purchases_and_stock_corrections(): void
    {
        $vendor = Vendor::factory()->create();

        $this->postJson('/api/v1/bulk-purchases', [
            'vendor_id' => $vendor->id, 'purchase_date' => today()->toDateString(),
            'poultry_type' => 'breeder', 'quantity' => 1000, 'rate' => 400,
        ])->assertCreated()->assertJsonPath('data.amount', 400000)->assertJsonPath('data.kind', 'stocking');

        $this->getJson('/api/v1/stock')
            ->assertOk()
            ->assertJsonPath('data.1.poultry_type', 'breeder')
            ->assertJsonPath('data.1.warehouse', 1000)
            ->assertJsonPath('data.1.value', 400000);

        $this->postJson('/api/v1/stock/losses', ['poultry_type' => 'breeder', 'quantity' => 12])->assertJsonValidationErrors('reason');
        $this->postJson('/api/v1/stock/losses', ['poultry_type' => 'breeder', 'quantity' => 12, 'reason' => 'Dead birds'])->assertCreated();
        $this->postJson('/api/v1/stock/adjustments', ['poultry_type' => 'breeder', 'counted' => 980, 'reason' => 'Evening count'])
            ->assertCreated()
            ->assertJsonPath('data.warehouse_change', -8);

        $this->assertSame(980.0, app(StockService::class)->warehouseBalance(PoultryType::Breeder));
        $this->getJson('/api/v1/stock/movements?type=breeder')->assertOk()->assertJsonCount(3, 'data');
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.stock.1.warehouse', 980);
    }

    public function test_only_open_orders_can_be_changed_or_cancelled(): void
    {
        $order = Order::factory()->withItem()->create();

        $this->putJson("/api/v1/orders/{$order->id}", [
            'delivery_date' => today()->toDateString(),
            'items' => [['poultry_type' => 'broiler', 'quantity' => 150]],
        ])->assertOk()->assertJsonPath('data.items.0.quantity', 150);

        $this->postJson("/api/v1/orders/{$order->id}/deliver")->assertOk();
        $this->putJson("/api/v1/orders/{$order->id}", [
            'delivery_date' => today()->toDateString(),
            'items' => [['poultry_type' => 'broiler', 'quantity' => 10]],
        ])->assertUnprocessable();
        $this->postJson("/api/v1/orders/{$order->id}/cancel")->assertUnprocessable();

        $this->postJson("/api/v1/orders/{$order->id}/reopen")->assertOk();
        $this->postJson("/api/v1/orders/{$order->id}/cancel")->assertOk();
        $this->assertSame(OrderStatus::Cancelled, $order->fresh()->status);
    }

    public function test_customers_can_be_searched_and_kept_when_they_have_history(): void
    {
        $customer = Customer::factory()->create(['name' => 'Royal Caterers', 'phone' => '923004445556']);
        Customer::factory()->create(['name' => 'Grill House']);
        Order::factory()->for($customer)->withItem()->create();

        $this->getJson('/api/v1/customers?search=royal')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/customers?search=4445556')->assertOk()->assertJsonPath('data.0.name', 'Royal Caterers');
        $this->deleteJson("/api/v1/customers/{$customer->id}")->assertUnprocessable();
        $this->getJson("/api/v1/customers/{$customer->id}/orders")->assertOk()->assertJsonCount(1, 'data');
    }
}
