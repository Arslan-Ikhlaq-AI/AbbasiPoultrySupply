<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\Unit;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockReportService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Broiler loses weight on the way. The standard is 2 kg per maund: a maund is
 * bought as 40 kg and delivered as 38 kg, and the customer pays for the full
 * maund. Stock and money stay counted in maund; only the weight said for a
 * customer is the lighter one.
 */
class BroilerDeliveryWeightTest extends TestCase
{
    use RefreshDatabase;

    private const TODAY = '2026-12-18';

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(self::TODAY.' 09:00');
    }

    public function test_a_maund_is_40_kg_bought_and_38_kg_delivered(): void
    {
        $broiler = PoultryType::Broiler;

        $this->assertSame(40, Unit::KG_PER_MAUND);
        $this->assertSame(38, Unit::DELIVERY_KG_PER_MAUND);

        // Bought, collected, in stock.
        $this->assertSame('10 maund (400 kg)', $broiler->format(400));
        // Ordered by or delivered to a customer.
        $this->assertSame('10 maund (380 kg)', $broiler->formatDelivery(400));
        $this->assertSame('0.25 maund (9.5 kg)', $broiler->formatDelivery(10));
        $this->assertSame('0 maund', $broiler->formatDelivery(0));

        $this->assertSame(380.0, $broiler->deliveryWeight(400));
        $this->assertSame(400.0, $broiler->fromDeliveryWeight(380));
        $this->assertNull($broiler->deliveryWeight(null));

        // A customer's kg is weight in the hand; maund is maund.
        $this->assertSame(400.0, $broiler->soldToBase(380, Unit::Kg));
        $this->assertSame(400.0, $broiler->soldToBase(10, Unit::Maund));
    }

    public function test_only_broiler_loses_weight(): void
    {
        $this->assertSame('50 kg', PoultryType::Breeder->formatDelivery(50));
        $this->assertSame('25 pcs', PoultryType::Layer->formatDelivery(25));
        $this->assertSame(50.0, PoultryType::Breeder->deliveryWeight(50));
        $this->assertSame(50.0, PoultryType::Breeder->soldToBase(50, Unit::Kg));
        $this->assertSame(25.0, PoultryType::Layer->deliveryWeight(25));
    }

    /** 10 maund collected, 10 maund delivered: the customer pays 10 maund and the vehicle is empty. */
    public function test_what_is_collected_as_40_is_delivered_as_38_and_nothing_stays_on_the_vehicle(): void
    {
        $office = User::factory()->create();
        $driverUser = User::factory()->role(UserRole::Driver)->create();
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $trip = Trip::factory()->create(['driver_id' => $driver->id, 'trip_date' => self::TODAY]);
        $this->setSellingRates(self::TODAY);

        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);
        $stock = app(StockService::class);

        // Bought at Rs 20,800 per maund (520 per kg of 40), sold at Rs 22,400 per maund (560).
        $pickup = $plans->addItem($plans->forDate(self::TODAY), Vendor::factory()->create(), PoultryType::Broiler, 400, 520, $trip);
        $order = $orders->create(Customer::factory()->create(), self::TODAY, [['poultry_type' => PoultryType::Broiler, 'quantity' => 400, 'rate' => 560]]);
        $orders->assign([$order], $trip);

        // The driver sees 400 kg to collect and 380 kg to hand over.
        Sanctum::actingAs($driverUser);
        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonPath('data.pickups.0.quantity', 400)
            ->assertJsonPath('data.deliveries.0.items.0.quantity', 400)
            ->assertJsonPath('data.deliveries.0.items.0.delivery_weight', 380)
            ->assertJsonPath('data.deliveries.0.items.0.delivered_weight', null);

        $plans->collect($pickup, 400, $office);
        $this->assertSame(400.0, $stock->tripBalance($trip, PoultryType::Broiler));

        // Delivered: 10 maund, typed in maund as the app does.
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items->first()->id, 'delivered_quantity' => 10, 'unit' => 'maund']],
        ])
            ->assertOk()
            ->assertJsonPath('data.status', OrderStatus::Delivered->value)
            ->assertJsonPath('data.items.0.delivered_quantity', 400)
            ->assertJsonPath('data.items.0.delivered_weight', 380)
            // 10 maund at Rs 22,400: the full maund is paid, not 9.5.
            ->assertJsonPath('data.total_amount', 224000);

        // The 2 kg per maund is not left on the vehicle and needs no loss entry.
        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(0, $stock->unsettledTripStock()->count());
    }

    /**
     * The last customer was to get 38 kg (1 maund) and the vehicle had only 30 kg.
     * The customer pays for the 30 kg, and the 8 kg that was not there is weight loss at once.
     */
    public function test_when_the_vehicle_has_less_than_the_order_the_rest_is_weight_loss(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(40, 40);
        $item = $order->items->first();

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $item->id, 'delivered_weight' => 30, 'nothing_left' => true]],
        ])
            ->assertOk()
            ->assertJsonPath('data.status', OrderStatus::PartiallyDelivered->value)
            ->assertJsonPath('data.items.0.delivered_weight', 30)
            // 30 kg is 30/38 maund, stored as 31.58: billed at Rs 560, not for the full maund.
            ->assertJsonPath('data.items.0.delivered_quantity', 31.58)
            ->assertJsonPath('data.total_amount', 17684.8);

        $stock = app(StockService::class);
        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));

        $loss = StockMovement::query()->where('type', StockMovementType::Loss)->sole();
        $this->assertSame('8.42', $loss->quantity);
        $this->assertSame($item->id, $loss->order_item_id);
        $this->assertSame('Weight loss', StockReportService::reasonOf($loss->reason));

        // The driver sees it in kg: 2 kg standard and 8 kg more, 10 kg of the 40 in all.
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.standard_loss', 2)
            ->assertJsonPath('data.vehicle_stock.types.0.lost_weight', 8)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 0);

        // Corrected in the office: the loss goes with the delivery.
        app(OrderService::class)->reopen($order->fresh());
        $this->assertSame(0, StockMovement::query()->where('type', StockMovementType::Loss)->count());
        $this->assertSame(40.0, $stock->tripBalance($trip, PoultryType::Broiler));
    }

    /** 1 maund ordered (36 kg for this customer), 30 kg left: the driver types the loss, the rate and the bill. */
    public function test_the_loss_the_rate_and_the_bill_can_be_typed_at_the_delivery(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(40, 40);
        $item = $order->items->first();
        $item->update(['kg_per_maund' => 36]);
        $url = "/api/v1/driver/orders/{$order->id}/deliver";
        $line = ['id' => $item->id, 'delivered_weight' => 30, 'nothing_left' => true];

        // 6 kg is left after the 30: 7 cannot be lost.
        $this->postJson($url, ['items' => [[...$line, 'lost_weight' => 7]]])
            ->assertUnprocessable()->assertJsonValidationErrors('items.0.lost_weight');
        $this->assertTrue($order->fresh()->status->isOpen());

        $this->postJson($url, [
            'items' => [[...$line, 'lost_weight' => 4, 'rate' => 550]],
            'manual_bill' => true,
            'bill_amount' => 18000,
        ])
            ->assertOk()
            ->assertJsonPath('data.items.0.rate', 550)
            ->assertJsonPath('data.rate_amount', 18331.5)
            ->assertJsonPath('data.total_amount', 18000);

        // 4 kg on the scale (4.44 stored) is lost, the other 2 kg are still on the vehicle.
        $this->assertSame('4.44', StockMovement::query()->where('type', StockMovementType::Loss)->sole()->quantity);
        $this->assertSame(2.23, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));
        $this->assertDatabaseHas('activity_logs', ['action' => 'order.rates_changed']);
    }

    /** All 6 kg typed as loss: nothing stays behind through rounding. */
    public function test_a_typed_loss_of_all_that_is_left_empties_the_vehicle(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(40, 40);
        $item = $order->items->first();
        $item->update(['kg_per_maund' => 36]);

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $item->id, 'delivered_weight' => 30, 'nothing_left' => true, 'lost_weight' => 6]],
        ])->assertOk()->assertJsonPath('data.total_amount', 18664.8);

        $this->assertSame(0.0, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));
    }

    /**
     * 3 maund (114 kg) in the vehicle and the last customer ordered 1. They take all there is,
     * 100 kg on the scale: the other 14 kg is weight loss when the driver says so.
     */
    public function test_the_last_customer_takes_more_than_the_order_and_the_rest_is_weight_loss(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(120, 40);

        $this->actingAs(User::factory()->create())->get('/orders?date='.self::TODAY)
            ->assertInertia(fn ($page) => $page
                ->where('onVehicle.0.quantity', 120)
                ->where('onVehicle.0.to_deliver', 40));
        Sanctum::actingAs($trip->driver->user);

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items->first()->id, 'delivered_weight' => 100, 'nothing_left' => true, 'lost_weight' => 14]],
        ])
            ->assertOk()
            ->assertJsonPath('data.status', OrderStatus::Delivered->value)
            ->assertJsonPath('data.items.0.delivered_weight', 100);

        $this->assertSame(0.0, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.lost_weight', 14)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 0);
    }

    /** The same, but the 14 kg is still there: nothing is lost and it comes back to the warehouse. */
    public function test_what_the_last_customer_left_goes_to_the_warehouse(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(120, 40);

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items->first()->id, 'delivered_weight' => 100]],
        ])->assertOk();

        $stock = app(StockService::class);
        $this->assertSame(14.74, $stock->tripBalance($trip, PoultryType::Broiler));

        $this->postJson("/api/v1/driver/trips/{$trip->id}/end", [
            'items' => [['poultry_type' => 'broiler', 'weight' => 14]],
        ])->assertOk();

        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(14.74, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(0, StockMovement::query()->where('type', StockMovementType::Loss)->count());
    }

    /** Less was given but the rest is still in the vehicle: it is weighed when the vehicle is unloaded. */
    public function test_what_is_left_is_weighed_when_the_vehicle_is_unloaded(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(80, 40);

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items->first()->id, 'delivered_weight' => 30]],
        ])->assertOk();

        // 2 maund collected, 30 kg given: 46 kg should still be there. Nothing is lost yet.
        $stock = app(StockService::class);
        $this->assertSame(48.42, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(0, StockMovement::query()->where('type', StockMovementType::Loss)->count());

        // 40 kg came off on the scale: 6 kg is weight loss.
        $this->postJson("/api/v1/driver/trips/{$trip->id}/end", [
            'items' => [['poultry_type' => 'broiler', 'weight' => 40]],
        ])->assertOk();

        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(42.11, $stock->warehouseBalance(PoultryType::Broiler));

        $loss = StockMovement::query()->where('type', StockMovementType::Loss)->sole();
        $this->assertSame('6.31', $loss->quantity);
        $this->assertSame(StockService::SHORT_AT_UNLOADING, $loss->reason);
        $this->assertSame('Weight loss', StockReportService::reasonOf($loss->reason));
    }

    /** More than the order was given: the bill follows it. */
    public function test_the_bill_follows_what_was_given_when_it_is_more_than_the_order(): void
    {
        [, $order] = $this->collectedAndOrdered(80, 40);

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items->first()->id, 'delivered_weight' => 40]],
        ])
            ->assertOk()
            ->assertJsonPath('data.status', OrderStatus::Delivered->value)
            ->assertJsonPath('data.items.0.delivered_quantity', 42.11)
            ->assertJsonPath('data.items.0.delivered_weight', 40)
            ->assertJsonPath('data.total_amount', 23581.6);
    }

    /** The last customer asks for more than is left: the app refuses it and nothing is saved. */
    public function test_a_driver_cannot_deliver_more_than_is_in_the_vehicle(): void
    {
        [$trip, $order] = $this->collectedAndOrdered(40, 40);
        $id = $order->items->first()->id;
        $url = "/api/v1/driver/orders/{$order->id}/deliver";
        $message = 'Only 1 maund (38 kg) of Broiler is left in the vehicle. You cannot deliver 2 maund (76 kg).';

        // In maund and in kg on the scale, in the app and on the driver's web page.
        $this->postJson($url, ['items' => [['id' => $id, 'delivered_quantity' => 2, 'unit' => 'maund']]])
            ->assertUnprocessable()->assertJsonPath('message', $message);
        $this->postJson($url, ['items' => [['id' => $id, 'delivered_weight' => 76]]])
            ->assertUnprocessable()->assertJsonPath('message', $message);
        $this->actingAs($trip->driver->user)
            ->post(route('driver.deliver', $order), ['items' => [['id' => $id, 'delivered_quantity' => 2, 'unit' => 'maund']]])
            ->assertSessionHasErrors(['items.0.delivered_quantity' => $message]);

        $this->assertTrue($order->fresh()->status->isOpen());
        $this->assertSame(40.0, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));

        // All that is left can be given.
        Sanctum::actingAs($trip->driver->user);
        $this->postJson($url, ['items' => [['id' => $id, 'delivered_weight' => 38]]])->assertOk();
        $this->assertSame(0.0, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));
    }

    /** Leaving the items out means "all that was ordered", which the vehicle must have too. */
    public function test_the_full_order_is_refused_when_the_vehicle_has_less(): void
    {
        [, $order] = $this->collectedAndOrdered(40, 80);

        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver")->assertUnprocessable();

        // The office can still write it down.
        app(OrderService::class)->deliver($order->fresh());
        $this->assertSame(OrderStatus::Delivered, $order->fresh()->status);
    }

    public function test_what_an_earlier_customer_got_extra_is_not_weight_loss_at_the_last_one(): void
    {
        // 12 maund on the vehicle for 4 + 8. The first customer gets 4.5, so 7.5 are left.
        [$trip, $first] = $this->collectedAndOrdered(480, 160);
        $orders = app(OrderService::class);
        $last = $orders->create(Customer::factory()->create(), self::TODAY, [['poultry_type' => PoultryType::Broiler, 'quantity' => 320, 'rate' => 560]]);
        $orders->assign([$last], $trip);

        $give = fn (Order $order, float $maund) => $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items()->first()->id, 'delivered_quantity' => $maund, 'unit' => 'maund']],
        ])->assertOk();

        $give($first, 4.5);
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 300)
            ->assertJsonPath('data.vehicle_stock.types.0.to_deliver', 320);
        $give($last, 7.5);

        // Each pays for what they got, the vehicle is empty and nothing was lost.
        $this->assertEquals(180 * 560, $first->fresh()->total_amount);
        $this->assertEquals(300 * 560, $last->fresh()->total_amount);
        $this->assertSame(0.0, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(0, StockMovement::query()->where('type', StockMovementType::Loss)->count());
    }

    /**
     * A driver's trip with broiler collected from a vendor and one order on it,
     * the driver signed in to the app.
     *
     * @return array{0: Trip, 1: Order}
     */
    private function collectedAndOrdered(float $collected, float $ordered): array
    {
        $driverUser = User::factory()->role(UserRole::Driver)->create();
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $trip = Trip::factory()->create(['driver_id' => $driver->id, 'trip_date' => self::TODAY]);
        $this->setSellingRates(self::TODAY);

        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);

        $pickup = $plans->addItem($plans->forDate(self::TODAY), Vendor::factory()->create(), PoultryType::Broiler, $collected, 520, $trip);
        $plans->collect($pickup, $collected, $driverUser);

        $order = $orders->create(Customer::factory()->create(), self::TODAY, [['poultry_type' => PoultryType::Broiler, 'quantity' => $ordered, 'rate' => 560]]);
        $orders->assign([$order], $trip);

        Sanctum::actingAs($driverUser);

        return [$trip, $order->fresh()->load('items')];
    }
}
