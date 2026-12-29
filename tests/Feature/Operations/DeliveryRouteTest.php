<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Services\CashService;
use App\Services\CustomerRouteService;
use App\Services\DaySheetService;
use App\Services\OrderService;
use App\Services\OverallReportService;
use App\Services\PaymentService;
use App\Services\ReportService;
use App\Services\SettlementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Customers have a place on the usual route, every trip starts out with that
 * route (and may be changed), and the driver delivers in that order.
 */
class DeliveryRouteTest extends TestCase
{
    use RefreshDatabase;

    private User $driverUser;

    private Trip $trip;

    protected function setUp(): void
    {
        parent::setUp();

        $this->setSellingRates();
        $this->driverUser = User::factory()->role(UserRole::Driver)->create();
        $this->trip = Trip::factory()->create([
            'driver_id' => Driver::factory()->create(['user_id' => $this->driverUser->id])->id,
        ]);
        $this->actingAs(User::factory()->create());
    }

    /** Customers with these names on the route, in this order. */
    private function route(string ...$names): void
    {
        $ids = array_map(fn (string $name) => Customer::factory()->create(['name' => $name])->id, $names);
        app(CustomerRouteService::class)->save($ids);
    }

    private function order(string $customer): Order
    {
        return app(OrderService::class)->create(Customer::where('name', $customer)->sole(), today()->toDateString(), [
            ['poultry_type' => PoultryType::Broiler, 'quantity' => 50, 'rate' => 560],
        ]);
    }

    /** @param  list<Order>  $orders */
    private function give(array $orders, ?Trip $trip = null): void
    {
        app(OrderService::class)->assign($orders, $trip ?? $this->trip);
    }

    /** @return list<string> */
    private function usualRoute(): array
    {
        $stops = app(CustomerRouteService::class)->stops();
        $this->assertSame($stops->isEmpty() ? [] : range(1, $stops->count()), $stops->pluck('route_position')->all());

        return $stops->pluck('name')->all();
    }

    /** @return list<string> */
    private function tripRoute(?Trip $trip = null): array
    {
        $orders = Order::query()->with('customer')->where('trip_id', ($trip ?? $this->trip)->id)->orderBy('stop_number')->get();
        $this->assertSame($orders->isEmpty() ? [] : range(1, $orders->count()), $orders->pluck('stop_number')->all());

        return $orders->pluck('customer.name')->all();
    }

    public function test_a_new_customer_is_put_at_the_chosen_place_and_the_others_move_down(): void
    {
        $this->route('A', 'B', 'C');

        $this->post(route('customers.store'), ['name' => 'New', 'phone' => '0300 1234567', 'route_position' => 2])->assertSessionHasNoErrors();
        $this->assertSame(['A', 'New', 'B', 'C'], $this->usualRoute());

        // Moved to the end (a number past the end is the end), then off the route.
        $new = Customer::where('name', 'New')->sole();
        $this->put(route('customers.update', $new), ['name' => 'New', 'phone' => '0300 1234567', 'route_position' => 99])->assertSessionHasNoErrors();
        $this->assertSame(['A', 'B', 'C', 'New'], $this->usualRoute());

        // A form that says nothing about the route leaves the place alone.
        $this->put(route('customers.update', $new), ['name' => 'New', 'phone' => '0300 1234567'])->assertSessionHasNoErrors();
        $this->assertSame(['A', 'B', 'C', 'New'], $this->usualRoute());

        $this->put(route('customers.update', $new), ['name' => 'New', 'phone' => '0300 1234567', 'route_position' => ''])->assertSessionHasNoErrors();
        $this->assertSame(['A', 'B', 'C'], $this->usualRoute());
    }

    public function test_a_customer_we_stop_selling_to_or_delete_leaves_no_gap(): void
    {
        $this->route('A', 'B', 'C', 'D');
        $b = Customer::where('name', 'B')->sole();

        $this->put(route('customers.update', $b), ['name' => 'B', 'phone' => $b->phone, 'is_active' => false, 'route_position' => 2])->assertSessionHasNoErrors();
        $this->assertSame(['A', 'C', 'D'], $this->usualRoute());

        $this->delete(route('customers.destroy', Customer::where('name', 'A')->sole()));
        $this->assertSame(['C', 'D'], $this->usualRoute());
    }

    public function test_the_route_page_saves_the_whole_route(): void
    {
        $this->route('A', 'B', 'C');
        $waiting = Customer::factory()->create(['name' => 'W']);
        [$a, $b, $c] = Customer::query()->orderBy('route_position')->whereNotNull('route_position')->pluck('id')->all();

        $this->get(route('delivery-route.index'))->assertInertia(fn (Assert $page) => $page
            ->component('delivery-route/index')
            ->where('stops.0.name', 'A')
            ->where('stops.2.route_position', 3)
            ->has('waiting', 1)
            ->where('waiting.0.name', 'W'));

        // B is not mentioned (someone else just added it): it stays, at the end. C is taken off.
        $this->put(route('delivery-route.update'), ['customer_ids' => [$waiting->id, $a], 'removed_ids' => [$c]])->assertSessionHasNoErrors();
        $this->assertSame(['W', 'A', 'B'], $this->usualRoute());

        $this->put(route('delivery-route.update'), ['customer_ids' => [], 'removed_ids' => [$waiting->id, $a, $b]])->assertSessionHasNoErrors();
        $this->assertSame([], $this->usualRoute());
    }

    public function test_orders_given_to_a_driver_follow_the_usual_route(): void
    {
        $this->route('A', 'B', 'C', 'D');
        Customer::factory()->create(['name' => 'Unplaced']);

        $this->give([$this->order('Unplaced'), $this->order('D'), $this->order('A')]);
        $this->assertSame(['A', 'D', 'Unplaced'], $this->tripRoute());

        // Later orders fall in line.
        $this->give([$this->order('C'), $this->order('B')]);
        $this->assertSame(['A', 'B', 'C', 'D', 'Unplaced'], $this->tripRoute());

        // Taken back, cancelled or deleted: the numbers close up.
        $by = fn (string $name) => Order::whereRelation('customer', 'name', $name)->sole();
        $this->post(route('orders.assign'), ['order_ids' => [$by('B')->id]]);
        $this->assertNull($by('B')->stop_number);
        $this->post(route('orders.cancel', $by('A')));
        $this->delete(route('orders.destroy', $by('D')));
        $this->assertSame(['C', 'Unplaced'], $this->tripRoute());
    }

    public function test_changing_one_trip_leaves_the_usual_route_and_other_trips_alone(): void
    {
        $this->route('A', 'B', 'C');
        $other = Trip::factory()->create();
        $this->give([$a = $this->order('A'), $b = $this->order('B'), $c = $this->order('C')]);
        $this->give([$this->order('A'), $this->order('B')], $other);

        $this->put(route('assignments.route', $this->trip), ['order_ids' => [$c->id, $a->id, $b->id]])->assertSessionHasNoErrors();

        $this->assertSame(['C', 'A', 'B'], $this->tripRoute());
        $this->assertSame(['A', 'B'], $this->tripRoute($other));
        $this->assertSame(['A', 'B', 'C'], $this->usualRoute());

        // Changing the usual route later does not move a trip that was already made.
        app(CustomerRouteService::class)->save([$b->customer_id, $a->customer_id, $c->customer_id]);
        $this->assertSame(['C', 'A', 'B'], $this->tripRoute());

        // Giving the same order to the same driver again keeps its place.
        $this->give([$a->fresh()]);
        $this->assertSame(['C', 'A', 'B'], $this->tripRoute());
    }

    public function test_a_trip_route_is_not_saved_over_deliveries_the_office_has_not_seen(): void
    {
        $this->route('A', 'B', 'C');
        $this->give([$a = $this->order('A'), $b = $this->order('B')]);
        $this->give([$this->order('C')]);

        $this->putJson(route('assignments.route', $this->trip), ['order_ids' => [$b->id, $a->id]])->assertUnprocessable();
        $this->assertSame(['A', 'B', 'C'], $this->tripRoute());
    }

    public function test_a_finished_stop_keeps_its_number_and_a_new_order_goes_behind_the_one_being_driven_to(): void
    {
        $this->route('A', 'B', 'C', 'D');
        $orders = app(OrderService::class);
        $this->give([$b = $this->order('B'), $c = $this->order('C'), $d = $this->order('D')]);
        $orders->deliver($b->fresh());

        // B was delivered while the office had the route open.
        $this->put(route('assignments.route', $this->trip), ['order_ids' => [$d->id, $b->id, $c->id]])->assertSessionHasNoErrors();
        $this->assertSame(['B', 'D', 'C'], $this->tripRoute());

        $orders->start($d->fresh());
        $this->give([$this->order('A')]);
        $this->assertSame(['B', 'D', 'A', 'C'], $this->tripRoute());
    }

    public function test_the_driver_can_only_work_on_the_next_stop(): void
    {
        $this->route('A', 'B', 'C');
        $this->give([$c = $this->order('C'), $b = $this->order('B'), $a = $this->order('A')]);
        $this->fillVehicle($this->trip, PoultryType::Broiler, 150);
        Sanctum::actingAs($this->driverUser);

        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.deliveries.*.customer.name', ['A', 'B', 'C'])
            ->assertJsonPath('data.deliveries.*.stop_number', [1, 2, 3])
            ->assertJsonPath('data.deliveries.*.locked', [false, true, true]);

        // The third stop cannot be started, delivered or failed first.
        $this->postJson("/api/v1/driver/orders/{$c->id}/start")->assertUnprocessable();
        $this->postJson("/api/v1/driver/orders/{$c->id}/deliver")->assertUnprocessable()->assertJsonFragment(['message' => 'This is not your next stop. Finish A first, or ask the office to change the route.']);
        $this->postJson("/api/v1/driver/orders/{$c->id}/fail", ['reason' => 'Closed'])->assertUnprocessable();
        $this->assertSame(OrderStatus::Pending, $c->fresh()->status);

        // One after the other, and a shop that is closed lets the driver go on.
        $this->postJson("/api/v1/driver/orders/{$a->id}/deliver")->assertOk();
        $this->postJson("/api/v1/driver/orders/{$c->id}/deliver")->assertUnprocessable();
        $this->postJson("/api/v1/driver/orders/{$b->id}/fail", ['reason' => 'Closed'])->assertOk();
        $this->getJson('/api/v1/driver/tasks')->assertJsonPath('data.deliveries.*.locked', [false, false, false]);
        $this->postJson("/api/v1/driver/orders/{$c->id}/deliver")->assertOk();
    }

    public function test_the_driver_screen_in_the_browser_follows_the_route_and_the_offices_changes(): void
    {
        $this->route('A', 'B');
        $this->give([$a = $this->order('A'), $b = $this->order('B')]);
        $this->fillVehicle($this->trip, PoultryType::Broiler, 100);
        $office = auth()->user();

        $this->actingAs($this->driverUser)->post(route('driver.deliver', $b));
        $this->assertSame(OrderStatus::Pending, $b->fresh()->status);

        $this->actingAs($office)->put(route('assignments.route', $this->trip), ['order_ids' => [$b->id, $a->id]]);
        $this->actingAs($this->driverUser)->post(route('driver.deliver', $b));
        $this->assertSame(OrderStatus::Delivered, $b->fresh()->status);
    }

    public function test_an_order_that_still_needs_checking_does_not_hold_the_driver_up(): void
    {
        $this->route('A', 'B');
        $this->give([$b = $this->order('B')]);
        $this->fillVehicle($this->trip, PoultryType::Broiler, 50);

        // First on the route, but from the website: not on the phone until it is checked.
        $a = $this->order('A');
        $a->update(['status' => OrderStatus::NeedsConfirmation]);
        $this->give([$a]);
        $this->assertNull($a->fresh()->sent_at);
        Sanctum::actingAs($this->driverUser);

        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonCount(1, 'data.deliveries')
            ->assertJsonPath('data.deliveries.0.stop_number', 1)
            ->assertJsonPath('data.deliveries.0.locked', false);
        $this->postJson("/api/v1/driver/orders/{$b->id}/deliver")->assertOk();
    }

    public function test_the_office_may_record_a_delivery_out_of_turn(): void
    {
        $this->route('A', 'B');
        $this->give([$this->order('A'), $b = $this->order('B')]);

        $this->post(route('orders.deliver', $b))->assertSessionHasNoErrors();
        $this->assertSame(OrderStatus::Delivered, $b->fresh()->status);
    }

    public function test_a_handed_over_vehicle_goes_on_with_the_changed_route(): void
    {
        $this->route('A', 'B', 'C');
        $next = Trip::factory()->create(['vehicle_id' => $this->trip->vehicle_id, 'shift' => 2]);
        $this->give([$a = $this->order('A'), $b = $this->order('B'), $c = $this->order('C')]);
        $this->put(route('assignments.route', $this->trip), ['order_ids' => [$c->id, $b->id, $a->id]]);
        app(OrderService::class)->deliver($c->fresh());

        $this->post(route('assignments.handover', $this->trip), ['move_open_work' => true])->assertSessionHasNoErrors();

        $this->assertSame(['B', 'A'], $this->tripRoute($next));
        $this->assertSame(['C'], $this->tripRoute());
    }

    public function test_the_api_reads_and_changes_both_routes(): void
    {
        $this->route('A', 'B');
        $this->give([$a = $this->order('A'), $b = $this->order('B')]);
        Sanctum::actingAs(User::factory()->create());

        $this->putJson('/api/v1/delivery-route', ['customer_ids' => [$b->customer_id, $a->customer_id]])
            ->assertOk()
            ->assertJsonPath('data.stops.*.name', ['B', 'A']);

        $this->putJson("/api/v1/trips/{$this->trip->id}/route", ['order_ids' => [$b->id, $a->id]])
            ->assertOk()
            ->assertJsonPath('data.orders.*.id', [$b->id, $a->id])
            ->assertJsonPath('data.orders.*.stop_number', [1, 2]);

        Sanctum::actingAs($this->driverUser);
        $this->putJson("/api/v1/trips/{$this->trip->id}/route", ['order_ids' => [$a->id, $b->id]])->assertForbidden();
    }

    public function test_lists_and_reports_show_customers_in_route_order(): void
    {
        $this->route('Zed', 'Mid', 'Abe');
        Customer::factory()->create(['name' => 'Aaa off route']);
        $today = today()->toDateString();
        $payments = app(PaymentService::class);

        // Made in another order than the route, and each paid a different amount.
        foreach (['Aaa off route' => 900, 'Abe' => 300, 'Zed' => 100, 'Mid' => 200] as $name => $amount) {
            $order = $this->order($name);
            $order->update(['status' => OrderStatus::Delivered, 'total_amount' => $amount * 10]);
            $payments->collect($order->customer, $amount, $today, PaymentMethod::Cash);
        }

        $expected = ['Zed', 'Mid', 'Abe', 'Aaa off route'];
        $names = fn (string $path) => fn ($rows) => collect($rows)->pluck($path)->all() === $expected;

        foreach ([
            [route('customers.index'), 'customers', 'name'],
            [route('orders.index', ['date' => $today]), 'orders', 'customer.name'],
            [route('orders.quick', ['date' => $today]), 'customers', 'name'],
            [route('payments.index', ['date' => $today]), 'outstanding', 'customer.name'],
            [route('payments.index', ['date' => $today]), 'collections', 'customer.name'],
            [route('payments.bills'), 'bills.data', 'customer.name'],
            [route('payments.history'), 'payments.data', 'customer.name'],
            [route('collections.index', ['date' => $today]), 'delivered', 'customer.name'],
        ] as [$url, $prop, $path]) {
            $this->get($url)->assertOk()->assertInertia(fn (Assert $page) => $page->where($prop, $names($path)));
        }

        $this->assertSame($expected, array_column(app(CashService::class)->report($today)['customers'], 'name'));
        $this->assertSame($expected, array_column(app(DaySheetService::class)->sheets($today, $today)[0]['customers'], 'name'));
        $this->assertSame($expected, array_column(app(SettlementService::class)->accountReport($today)['customers']['rows'], 'name'));
        $this->assertSame($expected, array_column(app(ReportService::class)->deliverySettlement($today, $today)['rows'], 'customer'));
        $this->assertSame($expected, array_column(app(OverallReportService::class)->report($today, $today)['customers']['rows'], 'name'));
    }
}
