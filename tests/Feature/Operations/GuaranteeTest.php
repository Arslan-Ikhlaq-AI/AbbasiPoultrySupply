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

    private function assertSuggests(float $died, float $left, PurchasePlanItem $item): void
    {
        $form = $this->onForm($item);
        $this->assertFalse($form['finished']);
        // Older app versions offer what is left as given back.
        $this->assertEquals([$died, $left, $left, 0], [$form['died'], $form['left'], $form['given_back'], $form['open_orders']]);
    }

    /** @param  array<string, mixed>  $data */
    private function claim(PurchasePlanItem $item, array $data)
    {
        return $this->from('/')->post(route('purchase-plan.items.guarantee', $item), ['poultry_type' => 'breeder', ...$data]);
    }

    /** @return array<string, mixed> */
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
        $this->assertSuggests(0, 100, $item);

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

        $this->assertSuggests(40, 60, $item);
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
        $this->assertSuggests(0, 0, $second);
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

    public function test_the_rest_can_be_split_between_warehouse_and_dead(): void
    {
        $item = $this->take(100);
        $this->sell(90);
        $this->assertEquals(90, $this->onForm($item)['delivered']);

        $this->claim($item, ['delivered' => 90, 'warehouse' => 5, 'died' => 5, 'given_back' => 0])->assertSessionHasNoErrors();

        // 95 at Rs 300: the 5 we keep are paid for, the 5 dead are not.
        $this->assertSame(28500.0, $this->vendor->balance());
        $this->assertSame([0.0, 5.0], [$this->onVehicle(), $this->inWarehouse()]);

        // The trip ends with nothing left, and correcting it afterwards moves the stock too.
        app(TripService::class)->end($this->trip);
        $this->assertSame(5.0, $this->inWarehouse());
        $this->claim($item, ['delivered' => 90, 'warehouse' => 8, 'died' => 2, 'given_back' => 0])->assertSessionHasNoErrors();
        $this->assertSame([0.0, 8.0], [$this->onVehicle(), $this->inWarehouse()]);
        $this->assertSame(29400.0, $this->vendor->balance());
    }

    public function test_after_the_trip_the_warehouse_gets_exactly_what_was_typed(): void
    {
        $item = $this->take(100);
        $this->sell(90);
        // All 10 were written off when the trip ended.
        app(TripService::class)->end($this->trip, null, ['breeder' => 0.0]);
        $this->assertSuggests(10, 0, $item);

        $this->claim($item, ['delivered' => 90, 'warehouse' => 6, 'died' => 4])->assertSessionHasNoErrors();
        $this->assertSame(6.0, $this->inWarehouse());

        // Saved again: nothing is counted twice.
        $this->claim($item, ['delivered' => 90, 'warehouse' => 6, 'died' => 4])->assertSessionHasNoErrors();
        $this->assertSame(6.0, $this->inWarehouse());
        $this->assertSame(0.0, $this->onVehicle());
    }

    public function test_two_guarantees_do_not_keep_the_same_birds(): void
    {
        $first = $this->take(100);
        $second = $this->take(100);
        $this->sell(190);
        app(TripService::class)->end($this->trip);
        $this->assertSame(10.0, $this->inWarehouse());

        $this->claim($first, ['delivered' => 90, 'warehouse' => 10, 'died' => 0]);
        $this->assertSuggests(0, 0, $second);
        $this->claim($second, ['delivered' => 100, 'warehouse' => 0, 'died' => 0]);

        $this->assertSame(10.0, $this->inWarehouse());
        $this->assertSame(60000.0, $this->vendor->balance());
    }

    public function test_the_office_can_change_the_amount_and_the_delivered_figure(): void
    {
        $item = $this->take(100);
        $this->sell(90);
        $claim = ['delivered' => 85, 'warehouse' => 5, 'died' => 10];

        $this->claim($item, [...$claim, 'amount' => 25000])->assertSessionHasNoErrors();
        $this->assertSame(25000.0, $this->vendor->balance());

        // Not said: the agreed amount stays. Empty: back to quantity x rate.
        $this->claim($item, $claim);
        $this->assertSame(25000.0, $this->vendor->balance());
        $this->get(route('vendor-payments.index'))->assertInertia(fn (Assert $page) => $page
            ->has('claims', 1)->where('claims.0.payable_amount', 25000)->where('claims.0.guarantee.delivered', 85));
        $this->claim($item, [...$claim, 'amount' => '']);
        $this->assertSame(27000.0, $this->vendor->balance());

        // More than was picked is refused.
        $this->claim($item, ['delivered' => 95, 'warehouse' => 5, 'died' => 5]);
        $this->assertSame(27000.0, $this->vendor->balance());

        $this->get(route('reports.vendors'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('report.vendors.0.rows.0.guarantee', 'Picked 100 kg, 85 kg delivered, 5 kg in the warehouse, 10 kg dead / lost'));
        $this->get(route('reports.vendors-pdf'))->assertOk();
    }

    public function test_the_last_driver_finishes_what_the_first_one_collected_but_cannot_set_the_amount(): void
    {
        $next = Trip::factory()->create(['trip_date' => $this->trip->trip_date, 'vehicle_id' => $this->trip->vehicle_id, 'driver_id' => Driver::factory(), 'shift' => 2]);
        $item = $this->take(100);
        $this->sell(50);
        app(TripService::class)->end($this->trip);
        $this->sell(40, $next);

        $user = User::factory()->role(UserRole::Driver)->create();
        $next->driver->update(['user_id' => $user->id]);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/driver/tasks')->assertOk()
            ->assertJsonPath('data.trips.0.guarantees.0.id', $item->id)
            ->assertJsonPath('data.trips.0.guarantees.0.guarantee.left', 10);
        $this->postJson("/api/v1/driver/pickups/{$item->id}/guarantee", ['poultry_type' => 'breeder', 'delivered' => 90, 'warehouse' => 5, 'died' => 5, 'amount' => 1])->assertOk();

        $this->assertSame(28500.0, $this->vendor->balance());
        $this->assertSame([0.0, 5.0], [$this->onVehicle($next), $this->inWarehouse()]);

        // Another vehicle's driver may not.
        $other = User::factory()->role(UserRole::Driver)->create();
        Trip::factory()->create(['trip_date' => $this->trip->trip_date, 'driver_id' => Driver::factory()->create(['user_id' => $other->id])]);
        Sanctum::actingAs($other);
        $this->postJson("/api/v1/driver/pickups/{$item->id}/guarantee", ['poultry_type' => 'breeder', 'delivered' => 100])->assertForbidden();
    }
}
