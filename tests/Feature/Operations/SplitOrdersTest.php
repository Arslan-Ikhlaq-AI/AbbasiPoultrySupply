<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\TransferStatus;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use App\Models\Vehicle;
use App\Services\OrderService;
use App\Services\OrderSplitService;
use App\Services\SettlementService;
use App\Services\StockService;
use App\Services\TripTransferService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * More to deliver than one vehicle has: orders shared over the trips, one order
 * with two drivers, birds taken from another vehicle on the road, and whose loss
 * it is when one driver gives what another one was short of.
 */
class SplitOrdersTest extends TestCase
{
    use RefreshDatabase;

    private const DAY = '2026-12-17';

    private User $office;

    private Trip $ali;

    private Trip $bilal;

    private Trip $hamza;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(self::DAY.' 10:00');
        $this->office = User::factory()->create();
        $this->setSellingRates(self::DAY);
        $this->actingAs($this->office);
        app(StockService::class)->adjustTo(PoultryType::Broiler, 40 * 400, 'Counted');
        [$this->ali, $this->bilal, $this->hamza] = [$this->trip('Ali', 40), $this->trip('Bilal', 60), $this->trip('Hamza', 40)];
    }

    private function trip(string $name, int $maund): Trip
    {
        $driver = Driver::factory()->create(['name' => $name, 'user_id' => User::factory()->role(UserRole::Driver)->create()->id]);

        return Trip::factory()->create([
            'trip_date' => self::DAY,
            'driver_id' => $driver->id,
            'vehicle_id' => Vehicle::factory()->create(['capacity_kg' => $maund * 40])->id,
        ]);
    }

    private function order(float $maund, int $stop = 1, ?Trip $trip = null): Order
    {
        $customer = Customer::factory()->create(['name' => "Customer {$stop}", 'route_position' => $stop]);
        $order = app(OrderService::class)->create($customer, self::DAY, [['poultry_type' => PoultryType::Broiler, 'quantity' => $maund * 40, 'rate' => 500]]);

        if ($trip !== null) {
            app(OrderService::class)->assign([$order], $trip);
        }

        return $order->refresh();
    }

    private function load(Trip $trip, float $maund): void
    {
        app(StockService::class)->load(PoultryType::Broiler, $maund * 40, $trip);
    }

    /** What is on the vehicle by the numbers, in maund. */
    private function onVehicle(Trip $trip): float
    {
        return app(StockService::class)->tripBalance($trip, PoultryType::Broiler) / 40;
    }

    private function lost(Trip $trip): float
    {
        return (float) StockMovement::query()->where('trip_id', $trip->id)->where('type', StockMovementType::Loss)->sum('quantity') / 40;
    }

    /** @return array<string, mixed> */
    private function phone(Trip $trip): array
    {
        Sanctum::actingAs($trip->driver->user);

        return $this->getJson('/api/v1/driver/tasks')->assertOk()->json('data');
    }

    private function deliver(Order $order, float $maund, bool $empty = false, array $extra = []): void
    {
        Sanctum::actingAs($order->trip->driver->user);
        $this->postJson("/api/v1/driver/orders/{$order->id}/deliver", [
            'items' => [['id' => $order->items()->value('id'), 'delivered_quantity' => $maund, 'unit' => 'maund', 'nothing_left' => $empty]],
            ...$extra,
        ])->assertOk();
    }

    /** @return array<string, mixed> */
    private function share(string $way, array $extra = []): array
    {
        return ['date' => self::DAY, 'way' => $way, 'trips' => [['id' => $this->ali->id, 'maund' => 40], ['id' => $this->bilal->id, 'maund' => 60], ['id' => $this->hamza->id, 'maund' => 40]], ...$extra];
    }

    /** @return array<int, Order> 8, 10, 16, 10 and 14 maund */
    private function fiveOrders(): array
    {
        return array_map(fn (int $maund, int $i) => $this->order($maund, $i + 1), [8, 10, 16, 10, 14], range(0, 4));
    }

    public function test_the_orders_are_shared_and_the_one_that_does_not_fit_is_split(): void
    {
        $orders = $this->fiveOrders();
        $plan = $this->getJson(route('assignments.plan', $this->share('split')))->assertOk()->json();

        $this->assertEquals([1600, 720, 0], array_column($plan['trips'], 'total'));
        $this->assertCount(1, $plan['cuts']);
        $this->assertEquals(4 * 40, $plan['cuts'][0]['items'][0]['quantity']);
        $this->assertSame([], $plan['left']);
        $this->assertSame(0, Order::query()->whereNotNull('trip_id')->count());

        $this->post(route('assignments.plan.apply'), $this->share('split', ['order_ids' => $plan['order_ids']]))->assertSessionHasNoErrors();

        $part = Order::query()->where('split_from_id', $orders[3]->id)->sole();
        $this->assertEquals([6 * 40, 4 * 40], [(float) $orders[3]->items()->value('quantity'), (float) $part->items()->value('quantity')]);
        $this->assertSame([$this->ali->id, $this->bilal->id], [$orders[3]->fresh()->trip_id, $part->trip_id]);
        $this->assertSame($this->bilal->id, $orders[4]->fresh()->trip_id);

        // Both drivers see their own part, and that there is another one.
        $mine = $this->phone($this->bilal)['deliveries'][0];
        $this->assertSame([2, 2, 'Ali'], [$mine['split']['part'], $mine['split']['parts'], $mine['split']['others'][0]['driver']]);

        // It still is one order of 10 maund for the day.
        $this->assertEquals(58 * 40, app(OrderService::class)->demand(self::DAY)['broiler']);
    }

    public function test_an_order_bigger_than_two_vehicles_goes_over_three(): void
    {
        $order = $this->order(120);
        $plan = $this->getJson(route('assignments.plan', $this->share('split')))->assertOk()->json();
        $this->post(route('assignments.plan.apply'), $this->share('split', ['order_ids' => $plan['order_ids']]))->assertSessionHasNoErrors();

        $quantities = Order::query()->orderBy('id')->get()->mapWithKeys(fn (Order $o) => [$o->trip_id => (float) $o->items()->value('quantity') / 40])->all();
        $this->assertEquals([$this->ali->id => 40.0, $this->bilal->id => 60.0, $this->hamza->id => 20.0], $quantities);
        $this->assertSame($order->id, Order::query()->latest('id')->value('split_from_id'));

        // No room at all: it stays with the office in one piece.
        $this->order(500, 9);
        $this->assertCount(1, $this->getJson(route('assignments.plan', $this->share('split')))->json('left'));
    }

    public function test_an_old_plan_is_not_applied(): void
    {
        $this->order(8);
        $plan = $this->getJson(route('assignments.plan', $this->share('split')))->json();
        $this->order(9, 2);

        $this->post(route('assignments.plan.apply'), $this->share('split', ['order_ids' => $plan['order_ids']]));
        $this->assertSame(0, Order::query()->whereNotNull('trip_id')->count());
    }

    public function test_the_driver_takes_the_rest_from_the_other_vehicle(): void
    {
        $orders = $this->fiveOrders();
        $plan = $this->getJson(route('assignments.plan', $this->share('pickup')))->assertOk()->json();
        $this->assertSame('pickup', $plan['cuts'][0]['how']);
        $this->post(route('assignments.plan.apply'), $this->share('pickup', ['order_ids' => $plan['order_ids']]))->assertSessionHasNoErrors();

        $transfer = TripTransfer::query()->sole();
        $this->assertSame([$this->bilal->id, $this->ali->id, $orders[3]->id], [$transfer->from_trip_id, $transfer->to_trip_id, $transfer->order_id]);
        $this->assertEquals(4 * 40, (float) $transfer->quantity);
        $this->assertSame(5, Order::count());

        $this->load($this->ali, 40);
        $this->load($this->bilal, 18);

        // Both see it, only the one who takes it can say how much.
        $this->assertSame('Bilal', $this->phone($this->ali)['transfers'][0]['from']['driver']);
        $this->assertSame(1, $this->phone($this->bilal)['summary']['transfers_to_give']);
        $take = ['poultry_type' => 'broiler', 'quantity' => 4, 'unit' => 'maund'];
        $this->postJson("/api/v1/driver/transfers/{$transfer->id}/receive", $take)->assertForbidden();

        Sanctum::actingAs($this->ali->driver->user);
        $this->postJson("/api/v1/driver/transfers/{$transfer->id}/receive", [...$take, 'quantity' => 19])->assertUnprocessable();
        $this->postJson("/api/v1/driver/transfers/{$transfer->id}/receive", $take)->assertOk();
        $this->postJson("/api/v1/driver/transfers/{$transfer->id}/receive", $take)->assertUnprocessable();

        $this->assertEquals([44, 14], [$this->onVehicle($this->ali), $this->onVehicle($this->bilal)]);

        foreach ([8, 10, 16, 10] as $i => $maund) {
            $this->deliver($orders[$i]->fresh(), $maund);
        }

        $this->assertEquals(0, $this->onVehicle($this->ali));

        // The report of each vehicle adds up.
        $trips = collect(app(SettlementService::class)->driverReport(self::DAY)['trips'])->keyBy('vehicle.id');
        $this->assertEquals([160, 1760, 0], [$trips[$this->ali->vehicle_id]['stock'][0]['moved'], $trips[$this->ali->vehicle_id]['stock'][0]['total'], $trips[$this->ali->vehicle_id]['stock'][0]['left']]);
        $this->assertEquals([-160, 560, 560], [$trips[$this->bilal->vehicle_id]['stock'][0]['moved'], $trips[$this->bilal->vehicle_id]['stock'][0]['total'], $trips[$this->bilal->vehicle_id]['stock'][0]['left']]);
    }

    public function test_a_trip_cannot_end_while_another_driver_waits_for_its_birds(): void
    {
        $order = $this->order(10, 1, $this->ali);
        $this->load($this->bilal, 4);
        $transfer = app(TripTransferService::class)->plan($this->bilal, $this->ali, PoultryType::Broiler, 160, $order);

        Sanctum::actingAs($this->bilal->driver->user);
        $this->postJson("/api/v1/driver/trips/{$this->bilal->id}/end")->assertUnprocessable();

        // Delivered without it: it is not needed any more.
        app(OrderService::class)->deliver($order);
        $this->assertSame(TransferStatus::Cancelled, $transfer->fresh()->status);
        $this->postJson("/api/v1/driver/trips/{$this->bilal->id}/end")->assertOk();
    }

    public function test_the_office_can_undo_birds_taken_over_by_mistake(): void
    {
        $this->load($this->bilal, 4);
        $transfers = app(TripTransferService::class);
        $transfer = $transfers->plan($this->bilal, $this->ali, PoultryType::Broiler, 160);
        $transfers->receive($transfer, 160);
        $this->assertEquals([4, 0], [$this->onVehicle($this->ali), $this->onVehicle($this->bilal)]);

        $this->post(route('transfers.cancel', $transfer))->assertSessionHasNoErrors();
        $this->assertEquals([0, 4], [$this->onVehicle($this->ali), $this->onVehicle($this->bilal)]);
    }

    /**
     * Ali has 8 of 10 maund and comes a maund short. Bilal gives his own 2 and that
     * maund. At his last customer 2 maund are missing: one he gave for Ali, one is his loss.
     */
    public function test_each_driver_gets_only_their_own_loss(): void
    {
        $order = $this->order(10, 1, $this->ali);
        $part = app(OrderSplitService::class)->split($order, [$order->items[0]->id => 2 * 40], $this->bilal);
        $last = $this->order(10, 2, $this->bilal);
        $this->load($this->ali, 8);
        $this->load($this->bilal, 12);

        $this->deliver($order->fresh(), 7, empty: true);
        $this->assertEquals([1, 0], [$this->lost($this->ali), $this->onVehicle($this->ali)]);

        // The maund is on Bilal's phone at once, with the reason.
        $stop = $this->phone($this->bilal)['deliveries'][0];
        $this->assertSame($part->id, $stop['id']);
        $this->assertEquals(3 * 40, $stop['items'][0]['quantity']);
        $this->assertSame('Ali', $stop['split']['gives'][0]['driver']);
        $this->assertEquals(40, $stop['split']['gives'][0]['quantity']);
        $this->assertSame('Bilal', $this->phone($this->ali)['deliveries'][0]['split']['covered'][0]['driver']);

        $this->deliver($part->fresh(), 3);
        // 9 by the numbers, 8 in the vehicle, 10 ordered.
        $this->assertEquals(9, $this->onVehicle($this->bilal));
        $this->deliver($last->fresh(), 8, empty: true);

        $this->assertEquals([1, 1], [$this->lost($this->ali), $this->lost($this->bilal)]);
        $this->assertEquals(0, $this->onVehicle($this->bilal));

        // The customer pays for 10 maund, once.
        $this->assertEquals(10 * 40 * 500, (float) $order->fresh()->total_amount + (float) $part->fresh()->total_amount);
        $this->assertEquals(20 * 40, app(OrderService::class)->demand(self::DAY)['broiler']);

        $drivers = collect(app(SettlementService::class)->driverReport(self::DAY)['drivers'])->keyBy('driver.name');
        $this->assertEquals([40, 40], [$drivers['Ali']['stock'][0]['lost'], $drivers['Bilal']['stock'][0]['lost']]);
        $this->assertEquals(40, $drivers['Bilal']['deliveries'][0]['split']['gives'][0]['given']);
        $this->assertEquals(40, $drivers['Bilal']['deliveries'][1]['split']['rest'][0]['quantity'] - 40);
    }

    public function test_a_customer_who_takes_less_gets_nothing_more_from_the_other_driver(): void
    {
        $order = $this->order(10, 1, $this->ali);
        $part = app(OrderSplitService::class)->split($order, [$order->items[0]->id => 80], $this->bilal);
        $this->load($this->ali, 8);

        $this->deliver($order->fresh(), 7);
        $this->assertEquals(80, (float) $part->items()->value('quantity'));
        $this->assertEquals(1, $this->onVehicle($this->ali));
    }

    public function test_correcting_the_short_delivery_takes_the_rest_back(): void
    {
        $order = $this->order(10, 1, $this->ali);
        $part = app(OrderSplitService::class)->split($order, [$order->items[0]->id => 80], $this->bilal);
        $this->load($this->ali, 8);
        $this->deliver($order->fresh(), 7, empty: true);
        $this->assertEquals(120, (float) $part->items()->value('quantity'));

        app(OrderService::class)->reopen($order->fresh());
        $this->assertEquals(80, (float) $part->items()->value('quantity'));
        $this->assertEquals([0, 8], [$this->lost($this->ali), $this->onVehicle($this->ali)]);
    }

    public function test_the_office_sends_what_was_missing_with_another_driver(): void
    {
        $order = $this->order(8, 1, $this->ali);
        $this->load($this->ali, 8);
        $this->deliver($order, 7, empty: true);

        $this->actingAs($this->office)->post(route('orders.rest', $order), ['trip_id' => $this->hamza->id])->assertSessionHasNoErrors();
        $rest = Order::query()->where('split_from_id', $order->id)->sole();
        $this->assertSame($this->hamza->id, $rest->trip_id);
        $this->assertEquals(40, (float) $rest->items()->value('quantity'));

        // Not twice.
        $this->post(route('orders.rest', $order), ['trip_id' => $this->bilal->id]);
        $this->assertSame(2, Order::count());

        $this->load($this->hamza, 1);
        $this->deliver($rest, 1);
        $this->assertEquals([1, 0], [$this->lost($this->ali), $this->lost($this->hamza)]);

        // The next day it is one order of 8 maund again.
        $this->setSellingRates('2026-12-18');
        $this->assertSame(1, app(OrderService::class)->copyLastDay('2026-12-18'));
        $this->assertEquals(320, (float) Order::query()->where('delivery_date', '2026-12-18')->sole()->items()->value('quantity'));
    }

    public function test_a_bill_typed_by_hand_is_shared_over_the_parts(): void
    {
        $order = $this->order(10, 1, $this->ali);
        app(OrderService::class)->setBill($order, 100000);
        $part = app(OrderSplitService::class)->split($order, [$order->items[0]->id => 80], $this->bilal);
        $this->assertEquals([80000, 20000], [(float) $order->fresh()->manual_amount, (float) $part->manual_amount]);

        // The app sends the bill back as it was: a maund less was given, so its money moves too.
        $this->load($this->ali, 8);
        $this->deliver($order->fresh(), 7, empty: true, extra: ['manual_bill' => true, 'bill_amount' => 80000]);
        $this->assertEquals([70000, 30000], [(float) $order->fresh()->total_amount, (float) $part->fresh()->manual_amount]);

        app(OrderService::class)->reopen($order->fresh());
        $this->assertEquals([80000, 20000], [(float) $order->fresh()->manual_amount, (float) $part->fresh()->manual_amount]);
    }

    public function test_an_order_is_split_by_hand_and_put_together_again(): void
    {
        $order = $this->order(8, 1, $this->ali);
        $item = $order->items[0];
        $split = fn (float $maund, ?int $trip) => $this->post(route('orders.split', $order), [
            'items' => [['id' => $item->id, 'poultry_type' => 'broiler', 'quantity' => $maund, 'unit' => 'maund']], 'trip_id' => $trip,
        ]);

        $split(8, $this->bilal->id);
        $split(9, $this->bilal->id);
        $split(2, $this->ali->id);
        $this->assertSame(1, Order::count());

        $split(2, $this->bilal->id)->assertSessionHasNoErrors();
        $part = Order::query()->latest('id')->firstOrFail();
        $this->assertSame([$order->id, $this->bilal->id, OrderStatus::Pending], [$part->split_from_id, $part->trip_id, $part->status]);
        $this->assertNotNull($part->sent_at);

        $this->post(route('orders.join', $part))->assertSessionHasNoErrors();
        $this->assertSame(1, Order::count());
        $this->assertEquals(320, (float) $item->fresh()->quantity);
    }

    public function test_broiler_is_split_in_kg_as_the_customer_weighs_it(): void
    {
        $order = $this->order(8, 1, $this->ali);
        $item = $order->items[0];
        $split = fn (float $kg) => $this->post(route('orders.split', $order), [
            'items' => [['id' => $item->id, 'poultry_type' => 'broiler', 'weight' => $kg]], 'trip_id' => $this->bilal->id,
        ]);

        // 8 maund is 304 kg for the customer: that is the whole order.
        $split(304);
        $split(305);
        $this->assertSame(1, Order::count());

        $split(76)->assertSessionHasNoErrors();
        $part = Order::query()->latest('id')->firstOrFail();
        $this->assertSame([2, $this->bilal->id], [Order::count(), $part->trip_id]);
        $this->assertEquals([240, 80], [(float) $item->fresh()->quantity, (float) $part->items[0]->quantity]);
    }

    public function test_breeder_is_split_in_kg_and_layer_in_pieces(): void
    {
        $order = $this->order(8, 1, $this->ali);
        $breeder = $order->items()->create(['poultry_type' => PoultryType::Breeder, 'quantity' => 100, 'rate' => 400]);
        $layer = $order->items()->create(['poultry_type' => PoultryType::Layer, 'quantity' => 50, 'rate' => 350]);

        $this->post(route('orders.split', $order), ['trip_id' => $this->bilal->id, 'items' => [
            ['id' => $order->items[0]->id, 'poultry_type' => 'broiler', 'quantity' => '', 'unit' => 'maund'],
            ['id' => $breeder->id, 'poultry_type' => 'breeder', 'quantity' => 30, 'unit' => 'kg'],
            ['id' => $layer->id, 'poultry_type' => 'layer', 'quantity' => 20, 'unit' => 'piece'],
        ]])->assertSessionHasNoErrors();

        $part = Order::query()->latest('id')->firstOrFail();
        $this->assertEquals(['breeder' => 30, 'layer' => 20], $part->items->mapWithKeys(fn ($i) => [$i->poultry_type->value => (float) $i->quantity])->all());
        $this->assertEquals([70, 30], [(float) $breeder->fresh()->quantity, (float) $layer->fresh()->quantity]);
    }

    public function test_a_smaller_order_takes_less_from_the_other_vehicle(): void
    {
        $order = $this->order(10, 1, $this->ali);
        $transfer = app(TripTransferService::class)->plan($this->bilal, $this->ali, PoultryType::Broiler, 160, $order);
        $change = fn (float $maund) => app(OrderService::class)->update($order->fresh(), self::DAY, [['poultry_type' => PoultryType::Broiler, 'quantity' => $maund * 40]]);

        $change(8);
        $this->assertEquals(80, (float) $transfer->fresh()->quantity);
        $change(5);
        $this->assertSame(TransferStatus::Cancelled, $transfer->fresh()->status);
    }

    public function test_deleting_the_first_part_keeps_the_others_together(): void
    {
        $order = $this->order(12);
        $splits = app(OrderSplitService::class);
        $second = $splits->split($order, [$order->items[0]->id => 80]);
        $third = $splits->split($order, [$order->items[0]->id => 80]);

        app(OrderService::class)->delete($order);
        $this->assertNull($second->fresh()->split_from_id);
        $this->assertSame($second->id, $third->fresh()->split_from_id);
    }

    public function test_the_pages_show_the_split_and_the_load(): void
    {
        $order = $this->order(42, 1, $this->ali);
        $this->get(route('assignments.index', ['date' => self::DAY]))->assertOk()->assertInertia(fn ($page) => $page
            ->where('trips.0.load.needs', 1680)->where('trips.0.load.limit', 1600)->has('trips.0.transfers', 0));

        app(OrderSplitService::class)->split($order, [$order->items[0]->id => 80], $this->bilal);
        $this->get(route('orders.index', ['date' => self::DAY]))->assertOk()->assertInertia(fn ($page) => $page->where('orders.0.split.parts', 2));
        $this->get(route('orders.quick', ['date' => '2026-12-18']))->assertOk()->assertInertia(fn ($page) => $page->where('customers.0.last.broiler', 1680));
    }
}
