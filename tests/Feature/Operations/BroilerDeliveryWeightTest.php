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
