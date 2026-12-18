<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\TripService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The shortcuts that cut the daily clicks: the quick order sheet, copying the
 * last day's orders, the plan that fills itself, the usual driver of a
 * customer, and the "Close the day" page.
 */
class EasyStepsTest extends TestCase
{
    use RefreshDatabase;

    private string $today;

    protected function setUp(): void
    {
        parent::setUp();

        $this->today = today()->toDateString();
        $this->setSellingRates();
        $this->actingAs(User::factory()->create());
    }

    public function test_the_quick_sheet_makes_one_order_per_customer_and_the_last_day_can_be_copied(): void
    {
        [$a, $b] = Customer::factory()->count(2)->create()->all();
        $yesterday = today()->subDay()->toDateString();

        $this->get(route('orders.quick'))
            ->assertInertia(fn ($page) => $page->component('orders/quick')->has('customers', 2)->where('customers.0.ordered', null));

        $this->post(route('orders.quick.store'), ['delivery_date' => $yesterday, 'rows' => [
            ['customer_id' => $a->id, 'items' => [
                ['poultry_type' => 'broiler', 'quantity' => 2, 'unit' => 'maund'],
                ['poultry_type' => 'layer', 'quantity' => 30, 'unit' => 'piece'],
            ]],
            ['customer_id' => $b->id, 'items' => [['poultry_type' => 'breeder', 'quantity' => 50, 'unit' => 'kg']]],
        ]])->assertRedirect(route('orders.index', ['date' => $yesterday]));

        $this->assertSame(2, Order::count());
        $first = Order::where('customer_id', $a->id)->sole();
        $this->assertSame(['80.00', '30.00'], $first->items->pluck('quantity')->all());

        // Today, one customer has ordered already: only the other one is copied.
        app(OrderService::class)->create($b, $this->today, [['poultry_type' => PoultryType::Breeder, 'quantity' => 10.0]]);

        $this->post(route('orders.copy'), ['date' => $this->today])->assertRedirect(route('orders.index', ['date' => $this->today]));
        $this->post(route('orders.copy'), ['date' => $this->today]);

        $today = Order::where('delivery_date', $this->today)->get();
        $this->assertCount(2, $today);
        $this->assertSame(['80.00', '30.00'], $today->firstWhere('customer_id', $a->id)->items->pluck('quantity')->all());

        // Both now show as "order already made" on the sheet.
        $this->get(route('orders.quick', ['date' => $this->today]))->assertInertia(fn ($page) => $page->where(
            'customers',
            fn ($customers) => (float) collect($customers)->firstWhere('id', $a->id)['ordered']['broiler'] === 80.0
                && collect($customers)->firstWhere('id', $b->id)['ordered'] !== null,
        ));
    }

    public function test_the_plan_fills_itself_from_the_cheapest_vendor_and_a_chosen_one_goes_first(): void
    {
        [$cheap, $dear] = Vendor::factory()->count(2)->create()->all();
        DailyRate::factory()->for($cheap)->create(['rate_date' => $this->today, 'rate' => 500]);
        $chosen = DailyRate::factory()->for($dear)->create(['rate_date' => $this->today, 'rate' => 520]);
        $customer = Customer::factory()->create();
        app(OrderService::class)->create($customer, $this->today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 400.0]]);
        $plan = app(PurchasePlanService::class)->forDate($this->today);

        $this->post(route('purchase-plan.fill', $plan))->assertRedirect(route('purchase-plan.index', ['date' => $this->today]));

        $item = PurchasePlanItem::sole();
        $this->assertSame($cheap->id, $item->vendor_id);
        $this->assertSame('400.00', $item->quantity);
        $this->assertSame('500.0000', $item->rate);

        // Everything is covered: a second press adds nothing.
        $this->post(route('purchase-plan.fill', $plan));
        $this->assertSame(1, PurchasePlanItem::count());

        // More is ordered, and one vendor is ticked on the rates page: that one is used.
        $chosen->update(['is_selected' => true]);
        app(OrderService::class)->create(Customer::factory()->create(), $this->today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 100.0]]);
        $this->post(route('purchase-plan.fill', $plan));

        $second = PurchasePlanItem::orderByDesc('id')->first();
        $this->assertSame($dear->id, $second->vendor_id);
        $this->assertSame('100.00', $second->quantity);
    }

    public function test_orders_go_to_the_usual_driver_of_the_customer_by_themselves(): void
    {
        [$bilal, $hamza] = Driver::factory()->count(2)->create()->all();
        $his = Customer::factory()->create(['usual_driver_id' => $bilal->id]);
        $theirs = Customer::factory()->create(['usual_driver_id' => $hamza->id]);
        $trip = Trip::factory()->create(['driver_id' => $bilal->id]);
        $orders = app(OrderService::class);
        $items = [['poultry_type' => PoultryType::Broiler, 'quantity' => 80.0]];

        // The driver has a trip today: the order is on it, and on the phone, at once.
        $order = $orders->create($his, $this->today, $items);
        $this->assertSame($trip->id, $order->trip_id);
        $this->assertNotNull($order->sent_at);

        // No trip yet for the other driver: the order waits, and goes along when the trip is made.
        $waiting = $orders->create($theirs, $this->today, $items);
        $this->assertNull($waiting->trip_id);

        $made = app(TripService::class)->create($this->today, $hamza, Vehicle::factory()->create());
        $this->assertSame($made->id, $waiting->fresh()->trip_id);
        $this->assertNotNull($waiting->fresh()->sent_at);

        // Set on the customer form.
        $this->put(route('customers.update', $his), [...$his->only('name', 'phone'), 'usual_driver_id' => $hamza->id])->assertSessionHasNoErrors();
        $this->assertSame($hamza->id, $his->fresh()->usual_driver_id);
    }

    public function test_the_close_the_day_page_shows_what_is_still_open(): void
    {
        $trip = Trip::factory()->create();

        $this->get(route('settlements.close'))->assertInertia(fn ($page) => $page
            ->component('settlements/close')
            ->where('trips.total', 1)
            ->where('trips.ended', 0)
            ->where('trips.ready', 1)
            ->where('driverSettled', false)
            ->where('accountSettled', false));

        // One press ends every trip that has nothing left to do.
        $this->post(route('assignments.end-finished'), ['trip_date' => $trip->trip_date])->assertRedirect();
        $this->assertNotNull($trip->fresh()->ended_at);

        $this->get(route('settlements.close'))->assertInertia(fn ($page) => $page
            ->where('trips.ended', 1)
            ->where('trips.ready', 0)
            ->where('trips.stock_out', 0));
    }

    public function test_the_trips_page_offers_the_same_trips_as_the_last_day(): void
    {
        $last = Trip::factory()->create(['trip_date' => today()->subDay()->toDateString()]);

        $this->get(route('assignments.index'))->assertInertia(fn ($page) => $page
            ->component('assignments/index')
            ->where('repeat.date', $last->trip_date)
            ->has('repeat.drivers', 1));

        $this->post(route('assignments.repeat'), ['trip_date' => $this->today])->assertRedirect();

        $this->assertSame(1, Trip::where('trip_date', $this->today)->count());
        $this->get(route('assignments.index'))->assertInertia(fn ($page) => $page->where('repeat', null));
    }
}
