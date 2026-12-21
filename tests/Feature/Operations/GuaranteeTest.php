<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\ReportService;
use App\Services\StockService;
use App\Services\TripService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Weak or ill birds taken "on guarantee": the vendor is paid only for what was
 * delivered. What died or went back is the vendor's.
 *
 * Breeder is used (kg on every side), bought at Rs 300 a kg: 400 kg taken,
 * 300 delivered.
 */
class GuaranteeTest extends TestCase
{
    use RefreshDatabase;

    private Vendor $vendor;

    private Trip $trip;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->create());
        $this->setSellingRates();
        $this->vendor = Vendor::factory()->create(['name' => 'Malik', 'opening_balance' => 0]);
        $this->trip = Trip::factory()->create(['trip_date' => today()->toDateString()]);
    }

    private function take(float $quantity = 400, bool $onGuarantee = true, ?Trip $trip = null): PurchasePlanItem
    {
        $plans = app(PurchasePlanService::class);
        $item = $plans->addItem($plans->forDate(today()->toDateString()), $this->vendor, PoultryType::Breeder, $quantity, 300, $trip ?? $this->trip, null, $onGuarantee);

        return $plans->collect($item, $quantity);
    }

    private function sell(float $quantity, ?Trip $trip = null): Order
    {
        $orders = app(OrderService::class);
        $order = $orders->create(Customer::factory()->create(), today()->toDateString(), [['poultry_type' => PoultryType::Breeder, 'quantity' => $quantity, 'rate' => 400]]);
        $orders->assign([$order], $trip ?? $this->trip);

        return $orders->deliver($order->fresh());
    }

    private function finish(PurchasePlanItem $item, float $died, float $givenBack)
    {
        return $this->from('/')->post(route('purchase-plan.items.guarantee', $item), ['poultry_type' => 'breeder', 'died' => $died, 'given_back' => $givenBack]);
    }

    private function onVehicle(?Trip $trip = null): float
    {
        return app(StockService::class)->tripBalance($trip ?? $this->trip, PoultryType::Breeder);
    }

    private function inWarehouse(): float
    {
        return app(StockService::class)->warehouseBalance(PoultryType::Breeder);
    }

    /** @return array{died: float, given_back: float, finished: bool, open_orders: int} */
    private function onForm(PurchasePlanItem $item): array
    {
        return collect($this->get(route('purchase-plan.index'))->inertiaProps('plan.items'))->firstWhere('id', $item->id)['guarantee'];
    }

    public function test_the_vendor_is_paid_only_for_what_was_delivered(): void
    {
        $item = $this->take();
        $this->assertSame(400.0, $this->onVehicle());
        $this->assertSame(0.0, $this->vendor->balance());

        $this->sell(300);
        // 100 is still in the vehicle, so that is what the form suggests.
        $this->assertEquals(['finished' => false, 'died' => 0, 'given_back' => 100, 'open_orders' => 0], $this->onForm($item));

        $this->finish($item, 40, 60)->assertSessionHasNoErrors()->assertRedirect('/');

        $this->assertSame(90000.0, $this->vendor->balance());
        $this->assertSame(300.0, (float) Purchase::sole()->quantity);
        $this->assertSame(0.0, $this->onVehicle());
        $this->assertSame(0.0, $this->inWarehouse());
        // 300 kg bought at 300 and sold at 400: the dead birds cost us nothing.
        $this->assertEquals(30000, app(ReportService::class)->summary(today()->toDateString(), today()->toDateString())['estimated_profit']);
    }

    public function test_it_can_be_corrected_and_undone(): void
    {
        $item = $this->take();
        $this->sell(300);
        $this->finish($item, 40, 60);
        $this->finish($item, 10, 50)->assertSessionHasNoErrors();

        // 340 to pay for; the 40 not accounted for is still on the vehicle, and ours.
        $this->assertSame(102000.0, $this->vendor->balance());
        $this->assertSame(40.0, $this->onVehicle());

        app(PurchasePlanService::class)->undoCollect($item->fresh());
        $this->assertSame(0.0, $this->vendor->balance());
        $this->assertNull($item->fresh()->guarantee_finished_at);
        $this->assertSame(0, StockMovement::query()->whereNotNull('purchase_id')->count());
    }

    public function test_it_can_be_finished_after_the_trip_ended(): void
    {
        $item = $this->take();
        $this->sell(300);
        // 60 came off the vehicle into the warehouse; 40 were dead and written off as a loss.
        app(TripService::class)->end($this->trip, null, ['breeder' => 60.0]);
        $this->assertSame(60.0, $this->inWarehouse());

        $this->assertEquals(['finished' => false, 'died' => 40, 'given_back' => 60, 'open_orders' => 0], $this->onForm($item));
        $this->finish($item, 40, 60)->assertSessionHasNoErrors();

        $this->assertSame(90000.0, $this->vendor->balance());
        $this->assertSame(0.0, $this->inWarehouse());
        $this->assertSame(0.0, $this->onVehicle());
        // The 40 dead are not lost a second time.
        $this->assertSame(40.0, (float) StockMovement::where('type', StockMovementType::Loss)->sum('quantity'));
    }

    public function test_birds_found_dead_at_the_customer_are_not_paid_for_and_do_not_move_stock_again(): void
    {
        $item = $this->take(300);
        $order = $this->sell(300);
        app(OrderService::class)->reportDead($order, [$order->items->first()->id => 20.0]);

        $this->assertEquals(20, $this->onForm($item)['died']);
        $this->finish($item, 20, 0)->assertSessionHasNoErrors();

        $this->assertSame(84000.0, $this->vendor->balance());
        $this->assertSame(0.0, $this->onVehicle());
        $this->assertSame(0.0, $this->inWarehouse());
    }

    public function test_the_next_driver_on_the_vehicle_can_have_what_is_left(): void
    {
        $next = Trip::factory()->create(['trip_date' => $this->trip->trip_date, 'vehicle_id' => $this->trip->vehicle_id, 'driver_id' => Driver::factory(), 'shift' => 2]);
        $item = $this->take();
        $this->sell(100);
        app(TripService::class)->end($this->trip);
        $this->assertSame(300.0, $this->onVehicle($next));
        $this->sell(200, $next);

        $this->assertEquals(100, $this->onForm($item)['given_back']);
        $this->finish($item, 40, 60)->assertSessionHasNoErrors();

        $this->assertSame(0.0, $this->onVehicle($next));
        $this->assertSame(90000.0, $this->vendor->balance());
    }

    public function test_two_guarantees_on_one_trip_do_not_count_the_same_birds(): void
    {
        $first = $this->take(200);
        $second = $this->take(200);
        $this->sell(300);
        app(TripService::class)->end($this->trip, null, ['breeder' => 60.0]);

        $this->finish($first, 40, 60)->assertSessionHasNoErrors();
        $this->assertEquals(['finished' => false, 'died' => 0, 'given_back' => 0, 'open_orders' => 0], $this->onForm($second));
        $this->finish($second, 0, 0)->assertSessionHasNoErrors();

        $this->assertSame(90000.0, $this->vendor->balance());
        $this->assertSame(0.0, $this->inWarehouse());
    }

    public function test_an_ordinary_pickup_is_paid_in_full_and_wrong_figures_are_refused(): void
    {
        $item = $this->take(100, false);
        $this->assertSame(30000.0, $this->vendor->balance());
        $this->finish($item, 10, 0);
        $this->assertSame(30000.0, $this->vendor->balance());

        $other = $this->take(100);
        $this->finish($other, 60, 60);
        $this->assertNull($other->fresh()->guarantee_finished_at);
        $this->finish($other, -1, 0)->assertSessionHasErrors('died');
    }

    public function test_the_driver_can_say_it_at_the_farm_and_finish_it_in_the_app(): void
    {
        $plans = app(PurchasePlanService::class);
        $item = $plans->addItem($plans->forDate(today()->toDateString()), $this->vendor, PoultryType::Broiler, 400, 500, $this->trip);
        $user = User::factory()->role(UserRole::Driver)->create();
        $this->trip->driver->update(['user_id' => $user->id]);
        Sanctum::actingAs($user);

        $this->postJson("/api/v1/driver/pickups/{$item->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 10, 'unit' => 'maund', 'on_guarantee' => true])
            ->assertOk()->assertJsonPath('data.on_guarantee', true)->assertJsonPath('data.guarantee.finished', false);

        $this->postJson("/api/v1/driver/pickups/{$item->id}/guarantee", ['poultry_type' => 'broiler', 'died' => 1, 'died_unit' => 'maund', 'given_back' => 2, 'given_back_unit' => 'maund'])
            ->assertOk()->assertJsonPath('data.payable_quantity', 280);

        $this->assertSame(140000.0, $this->vendor->balance());
        $this->getJson('/api/v1/driver/tasks')->assertOk()
            ->assertJsonPath('data.vehicle_stock.types.0.vendor_return', 80)
            ->assertJsonPath('data.vehicle_stock.types.0.lost', 40)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 280);

        $this->postJson("/api/v1/driver/pickups/{$this->take()->id}/guarantee", ['poultry_type' => 'breeder'])->assertOk();
    }

    public function test_vendor_payments_lists_the_guarantees_still_open(): void
    {
        $item = $this->take();

        $this->get(route('vendor-payments.index'))->assertInertia(fn (Assert $page) => $page
            ->has('guarantees', 1)->where('guarantees.0.id', $item->id));

        $this->finish($item, 0, 400);

        $this->get(route('vendor-payments.index'))->assertInertia(fn (Assert $page) => $page->has('guarantees', 0));
        $this->assertSame(0.0, $this->vendor->balance());
    }
}
