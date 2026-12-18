<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\TripStatus;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * One vehicle, two drivers on the same day: the first collects from the
 * vendors and delivers some orders, then hands the vehicle (and what is left
 * on it) to the second, who delivers the rest.
 */
class VehicleShiftTest extends TestCase
{
    use RefreshDatabase;

    private function order(float $quantity): Order
    {
        return app(OrderService::class)->create(
            Customer::factory()->create(),
            today()->toDateString(),
            [['poultry_type' => PoultryType::Broiler, 'quantity' => $quantity, 'rate' => 560]],
        );
    }

    /** @return array{0: Trip, 1: Trip} */
    private function twoShifts(): array
    {
        $today = today()->toDateString();
        $vehicle = Vehicle::factory()->create(['plate_number' => 'LEA-1234']);
        $bilal = Driver::factory()->create(['name' => 'Bilal']);
        $asif = Driver::factory()->create(['name' => 'Asif']);

        $this->post(route('assignments.store'), ['trip_date' => $today, 'driver_id' => $bilal->id, 'vehicle_id' => $vehicle->id])->assertSessionHasNoErrors();
        $this->post(route('assignments.store'), ['trip_date' => $today, 'driver_id' => $asif->id, 'vehicle_id' => $vehicle->id])->assertSessionHasNoErrors();

        return [
            Trip::where('driver_id', $bilal->id)->sole(),
            Trip::where('driver_id', $asif->id)->sole(),
        ];
    }

    public function test_the_same_vehicle_goes_out_with_two_drivers_in_turn(): void
    {
        $this->actingAs(User::factory()->create());

        [$first, $second] = $this->twoShifts();

        $this->assertSame(1, $first->shift);
        $this->assertSame(2, $second->shift);
        $this->assertTrue($first->nextShift()->is($second));
        $this->assertTrue($second->previousShift()->is($first));
        $this->assertSame(2, $first->shiftCount());

        // Removing the first driver moves the second up to shift 1.
        $this->delete(route('assignments.destroy', $first))->assertSessionHasNoErrors();
        $this->assertSame(1, $second->fresh()->shift);
    }

    public function test_the_vehicle_is_handed_over_with_its_stock_and_unfinished_work(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user);
        $today = today()->toDateString();
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);
        $stock = app(StockService::class);
        $this->setSellingRates($today);

        [$first, $second] = $this->twoShifts();

        // Bilal collects from two vendors; a third pickup is still to do.
        $plan = $plans->forDate($today);
        $a = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 300, 520, $first);
        $b = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 200, 520, $first);
        $later = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 100, 520, $first);
        $plans->confirm($plan, $user);
        $plans->send($plan, $user);
        $plans->collect($a, 300, $user);
        $plans->collect($b, 200, $user);

        // Each order goes to its own driver from the order list.
        $shop = $this->order(150);
        $hotel = $this->order(100);
        $market = $this->order(120);
        $this->post(route('orders.assign'), ['order_ids' => [$shop->id, $hotel->id], 'trip_id' => $first->id])->assertSessionHasNoErrors();
        $this->post(route('orders.assign'), ['order_ids' => [$market->id], 'trip_id' => $second->id])->assertSessionHasNoErrors();
        $orders->send(Order::all(), $user);

        // Bilal delivers the shop, then has to give the vehicle up before the hotel.
        $orders->deliver($shop->fresh(), [], 0, by: $user);
        $this->assertSame(350.0, $stock->tripBalance($first, PoultryType::Broiler));

        $this->post(route('assignments.handover', $first), ['move_open_work' => true])->assertSessionHasNoErrors();

        // The 350 kg left on the vehicle is now Asif's; nothing went through the warehouse.
        $this->assertSame(0.0, $stock->tripBalance($first, PoultryType::Broiler));
        $this->assertSame(350.0, $stock->tripBalance($second, PoultryType::Broiler));
        $this->assertSame(0.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(2, StockMovement::where('type', StockMovementType::Handover)->count());

        // Bilal's unfinished delivery and pickup went to Asif, still sent to the phone.
        $this->assertSame($second->id, $hotel->fresh()->trip_id);
        $this->assertNotNull($hotel->fresh()->sent_at);
        $this->assertSame($second->id, $later->fresh()->trip_id);
        $this->assertNotNull($later->fresh()->sent_at);
        $this->assertSame($first->id, $shop->fresh()->trip_id);
        $this->assertSame(TripStatus::Completed, $first->fresh()->status);

        // Asif collects the last pickup and delivers the rest from the same vehicle.
        $plans->collect($later->fresh(), 100, $user);
        $orders->deliver($hotel->fresh(), [], 0, by: $user);
        $orders->deliver($market->fresh(), [], 0, by: $user);

        $this->assertSame(OrderStatus::Delivered, $market->fresh()->status);
        $this->assertSame(PickupStatus::Collected, $later->fresh()->status);
        $this->assertSame(230.0, $stock->tripBalance($second, PoultryType::Broiler));
        $this->assertCount(1, $stock->unsettledTripStock($today));
    }

    public function test_handing_over_can_leave_the_unfinished_work_with_the_first_driver(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user);
        $this->setSellingRates(today()->toDateString());

        [$first, $second] = $this->twoShifts();
        $order = $this->order(100);
        app(OrderService::class)->assign([$order], $first, $user);

        $this->post(route('assignments.handover', $first), ['move_open_work' => false])->assertSessionHasNoErrors();

        $this->assertSame($first->id, $order->fresh()->trip_id);
        $this->assertSame(TripStatus::Completed, $first->fresh()->status);
    }

    public function test_the_last_driver_on_a_vehicle_has_no_one_to_hand_over_to(): void
    {
        $this->actingAs(User::factory()->create());

        [, $second] = $this->twoShifts();

        $this->from(route('assignments.index'))
            ->post(route('assignments.handover', $second))
            ->assertRedirect(route('assignments.index'));

        $this->assertSame(TripStatus::Planned, $second->fresh()->status);
    }

    public function test_leftover_stock_is_handed_on_from_the_warehouse_page(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user);
        $today = today()->toDateString();
        $plans = app(PurchasePlanService::class);
        $stock = app(StockService::class);

        [$first, $second] = $this->twoShifts();
        $plan = $plans->forDate($today);
        $pickup = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 80, 520, $first);
        $plans->collect($pickup, 80, $user);

        $this->get(route('warehouse.index'))->assertInertia(fn ($page) => $page
            ->where('unsettled.0.trip.id', $first->id)
            ->where('unsettled.0.next_driver', 'Asif')
        );

        $this->post(route('warehouse.settle', $first), ['poultry_type' => 'broiler', 'action' => 'handover'])->assertSessionHasNoErrors();

        $this->assertSame(0.0, $stock->tripBalance($first, PoultryType::Broiler));
        $this->assertSame(80.0, $stock->tripBalance($second, PoultryType::Broiler));
    }

    /**
     * Bilal collects 500 kg and delivers 150 kg; Asif drives the vehicle after him
     * and has an order of 120 kg. Both log in to the app.
     *
     * @return array{0: Trip, 1: Trip, 2: User, 3: User, 4: Order}
     */
    private function sharedWithLeftover(): array
    {
        $office = User::factory()->create();
        $this->actingAs($office);
        $today = today()->toDateString();
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);
        $this->setSellingRates($today);

        [$first, $second] = $this->twoShifts();
        $bilal = User::factory()->role(UserRole::Driver)->create();
        $asif = User::factory()->role(UserRole::Driver)->create();
        $first->driver->update(['user_id' => $bilal->id]);
        $second->driver->update(['user_id' => $asif->id]);

        $plan = $plans->forDate($today);
        $pickup = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 500, 520, $first);
        $plans->confirm($plan, $office);
        $plans->send($plan, $office);
        $plans->collect($pickup, 500, $office);

        $shop = $this->order(150);
        $market = $this->order(120);
        $orders->assign([$shop], $first, $office);
        $orders->assign([$market], $second, $office);
        $orders->send(Order::all(), $office);
        $orders->deliver($shop->fresh(), [], 0, by: $office);

        return [$first, $second, $bilal, $asif, $market->fresh()];
    }

    public function test_the_next_driver_sees_what_the_first_one_left_and_delivers_from_it(): void
    {
        [$first, $second, , $asif, $market] = $this->sharedWithLeftover();
        $stock = app(StockService::class);
        Sanctum::actingAs($asif);

        // Before anything is handed over, Asif's app already shows the 350 kg Bilal left.
        $this->getJson('/api/v1/driver/tasks')
            ->assertOk()
            ->assertJsonPath('data.vehicle_stock.types.0.poultry_type', 'broiler')
            ->assertJsonPath('data.vehicle_stock.types.0.taken_over', 350)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 350)
            ->assertJsonPath('data.vehicle_stock.steps.0.kind', 'taken_over')
            ->assertJsonPath('data.vehicle_stock.steps.0.name', 'Bilal')
            ->assertJsonPath('data.vehicle_stock.steps.0.left.0.quantity', 350);
        $this->assertSame(350.0, $stock->tripBalance($first, PoultryType::Broiler));

        // His first delivery takes the vehicle over, and comes off what Bilal left.
        $this->postJson("/api/v1/driver/orders/{$market->id}/deliver", ['amount_collected' => 0])->assertOk();

        $this->assertSame(0.0, $stock->tripBalance($first, PoultryType::Broiler));
        $this->assertSame(230.0, $stock->tripBalance($second, PoultryType::Broiler));
        $this->assertSame(2, StockMovement::where('type', StockMovementType::Handover)->count());

        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.taken_over', 350)
            ->assertJsonPath('data.vehicle_stock.types.0.delivered', 120)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 230)
            ->assertJsonPath('data.vehicle_stock.steps.0.name', 'Bilal')
            ->assertJsonPath('data.vehicle_stock.steps.1.left.0.quantity', 230);

        // A second tap does not take anything over twice.
        $this->postJson("/api/v1/driver/orders/{$market->id}/start")->assertStatus(422);
        $this->assertSame(2, StockMovement::where('type', StockMovementType::Handover)->count());
    }

    public function test_the_first_driver_ending_the_trip_leaves_the_stock_for_the_next(): void
    {
        [$first, $second, $bilal] = $this->sharedWithLeftover();
        $stock = app(StockService::class);
        Sanctum::actingAs($bilal);

        $this->getJson('/api/v1/driver/tasks')->assertJsonPath('data.next_driver', 'Asif');

        // No need to unload: the 350 kg stays on the vehicle for Asif.
        $this->postJson("/api/v1/driver/trips/{$first->id}/end")->assertOk();

        $this->assertNotNull($first->fresh()->ended_at);
        $this->assertSame(0.0, $stock->tripBalance($first, PoultryType::Broiler));
        $this->assertSame(350.0, $stock->tripBalance($second, PoultryType::Broiler));
        $this->assertSame(0.0, $stock->warehouseBalance(PoultryType::Broiler));
    }

    public function test_a_later_shift_does_not_take_the_vehicle_before_its_delivery_day(): void
    {
        [$first, $second, , $asif] = $this->sharedWithLeftover();
        $stock = app(StockService::class);
        $plans = app(PurchasePlanService::class);

        // Both shifts deliver tomorrow; today Asif only collects from a vendor.
        Trip::whereKey([$first->id, $second->id])->update(['trip_date' => today()->addDay()->toDateString()]);
        $plan = $plans->forDate(today()->toDateString());
        $pickup = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, 100, 520, $second->fresh());
        $plans->send($plan->fresh());
        Sanctum::actingAs($asif);

        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.trip.id', $second->id)
            ->assertJsonPath('data.vehicle_stock.types.0.taken_over', 0);
        $this->postJson("/api/v1/driver/pickups/{$pickup->id}/collect", ['poultry_type' => 'broiler', 'quantity' => 100])->assertOk();

        $this->assertSame(0, StockMovement::where('type', StockMovementType::Handover)->count());
        $this->assertSame(350.0, $stock->tripBalance($first, PoultryType::Broiler));
        $this->assertSame(100.0, $stock->tripBalance($second, PoultryType::Broiler));
    }
}
