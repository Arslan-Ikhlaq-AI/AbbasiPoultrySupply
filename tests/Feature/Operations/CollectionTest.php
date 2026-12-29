<?php

namespace Tests\Feature\Operations;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Expense;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Day 1 the driver delivers and takes what customers pay; day 2 the
 * accountant collects the rest, delivery by delivery.
 */
class CollectionTest extends TestCase
{
    use RefreshDatabase;

    private User $accountant;

    private Customer $shop;

    private Customer $hotel;

    private Customer $cafe;

    private Customer $old;

    private Order $shopOld;

    private Order $shopYesterday;

    private Trip $trip;

    /**
     * 5 Dec: shop gets Rs 28,000 and pays the driver half; cafe gets Rs 11,200 and pays nothing.
     * 9 Dec: shop gets Rs 56,000 and pays the driver Rs 20,000; hotel gets Rs 22,400 and pays it all.
     * A fourth customer only has an old balance of Rs 5,000 from before the system.
     * Today is 10 Dec.
     */
    protected function setUp(): void
    {
        parent::setUp();

        $this->accountant = User::factory()->role(UserRole::Accountant)->create();
        $this->shop = Customer::factory()->create(['name' => 'Shop', 'area' => 'Saddar', 'route_position' => 2]);
        $this->hotel = Customer::factory()->create(['name' => 'Hotel', 'area' => 'Saddar', 'route_position' => 3]);
        $this->cafe = Customer::factory()->create(['name' => 'Cafe', 'route_position' => 1]);
        $this->old = Customer::factory()->create(['name' => 'Old balance', 'opening_balance' => 5000]);

        [$this->shopOld] = $this->deliverDay('2026-12-05', [[$this->shop, 50, 14000], [$this->cafe, 20, 0]]);
        [$this->shopYesterday] = $this->deliverDay('2026-12-09', [[$this->shop, 100, 20000], [$this->hotel, 40, 22400]]);

        Expense::factory()->create(['expense_date' => '2026-12-09', 'name' => 'Diesel', 'amount' => 1000, 'paid_amount' => 1000]);

        $this->travelTo('2026-12-10 09:00');
    }

    /**
     * One driver delivers broiler at Rs 560 a kg, bought at Rs 500, each
     * customer paying the driver the amount given (cash).
     *
     * @param  list<array{0: Customer, 1: float, 2: float}>  $deliveries
     * @return list<Order>
     */
    private function deliverDay(string $date, array $deliveries): array
    {
        $this->travelTo($date.' 08:00');
        $this->setSellingRates($date);

        $this->trip = Trip::factory()->create(['trip_date' => $date]);
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);

        $plan = $plans->forDate($date);
        $item = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, array_sum(array_column($deliveries, 1)), 500, $this->trip);
        $plans->confirm($plan);
        $plans->collect($item, array_sum(array_column($deliveries, 1)));

        $made = [];

        foreach ($deliveries as [$customer, $kg, $paid]) {
            $order = $orders->create($customer, $date, [['poultry_type' => PoultryType::Broiler, 'quantity' => $kg, 'rate' => 560]]);
            $orders->assign([$order], $this->trip);
            $made[] = $orders->deliver($order->fresh(), [], $paid, PaymentMethod::Cash);
        }

        return $made;
    }

    public function test_the_accountant_lands_on_the_collection_list_after_logging_in(): void
    {
        $this->post(route('login.store'), ['email' => $this->accountant->email, 'password' => 'password'])
            ->assertRedirect(route('home', absolute: false));

        $this->get(route('home'))->assertRedirect(route('collections.index'));
    }

    public function test_it_opens_on_yesterday_with_each_customer_and_what_they_still_owe(): void
    {
        $this->actingAs($this->accountant)
            ->get(route('collections.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('collections/index')
                ->where('date', '2026-12-09')
                ->where('yesterday', '2026-12-09')
                ->has('delivered', 2)
                // The shop comes before the hotel on the route.
                ->where('delivered.0.customer.name', 'Shop')
                ->where('delivered.0.day.total', 56000)
                ->where('delivered.0.day.paid_driver', 20000)
                ->where('delivered.0.day.outstanding', 36000)
                ->where('delivered.0.day.status', 'partial')
                ->where('delivered.0.orders.0.items.0.quantity', 100)
                ->where('delivered.0.orders.0.driver', $this->trip->driver->name)
                // Its delivery of 5 Dec is half paid and still open.
                ->has('delivered.0.earlier', 1)
                ->where('delivered.0.earlier.0.id', $this->shopOld->id)
                ->where('delivered.0.earlier.0.paid_driver', 14000)
                ->where('delivered.0.earlier.0.outstanding', 14000)
                ->where('delivered.0.earlier.0.days_ago', 5)
                ->where('delivered.0.balance', 50000)
                ->where('delivered.1.customer.name', 'Hotel')
                ->where('delivered.1.day.status', 'paid_to_driver')
                ->where('delivered.1.balance', 0)
                // Below: customers with no delivery that day who still owe, by route.
                ->has('others', 2)
                ->where('others.0.customer.name', 'Cafe')
                ->where('others.0.balance', 11200)
                ->where('others.0.last_delivery', '2026-12-05')
                ->where('others.0.earlier.0.outstanding', 11200)
                ->where('others.1.customer.name', 'Old balance')
                ->where('others.1.opening_outstanding', 5000)
                ->where('drivers.rows.0.received', 42400)
                ->where('drivers.rows.0.cash', 42400)
                ->where('drivers.rows.0.handed_over', null)
                ->where('totals.customers', 2)
                ->where('totals.sales', 78400)
                ->where('totals.paid_driver', 42400)
                ->where('totals.day_outstanding', 36000)
                ->where('totals.customers_closed', 1)
                ->where('totals.earlier_outstanding', 14000)
                ->where('totals.others', 2)
                ->where('totals.others_outstanding', 16200)
                ->where('totals.all_outstanding', 66200)
            );
    }

    public function test_paying_in_full_closes_the_delivery_and_part_payment_keeps_it_open(): void
    {
        $this->actingAs($this->accountant);

        // Full: yesterday's delivery is closed.
        $this->post(route('payments.store'), [
            'customer_id' => $this->shop->id,
            'order_id' => $this->shopYesterday->id,
            'amount' => 36000,
            'method' => 'cash',
            'paid_on' => '2026-12-10',
        ])->assertRedirect();

        $this->assertSame('paid', $this->shopYesterday->fresh()->paymentStatus());

        // Part: the 5 Dec delivery stays on the list with what is left.
        $this->post(route('payments.store'), [
            'customer_id' => $this->shop->id,
            'order_id' => $this->shopOld->id,
            'amount' => 4000,
            'method' => 'cash',
            'paid_on' => '2026-12-10',
        ])->assertRedirect();

        $this->get(route('collections.index'))
            ->assertInertia(fn (Assert $page) => $page
                // The shop's day is closed, but it still owes for 5 Dec. The list stays in route order.
                ->where('delivered.0.customer.name', 'Shop')
                ->where('delivered.1.customer.name', 'Hotel')
                ->where('delivered.0.day.status', 'closed')
                ->where('delivered.0.day.paid_office', 36000)
                ->where('delivered.0.day.outstanding', 0)
                ->where('delivered.0.earlier.0.outstanding', 10000)
                ->where('delivered.0.earlier.0.paid_office', 4000)
                ->where('delivered.0.balance', 10000)
                ->where('totals.customers_closed', 2)
                ->where('totals.collected_today', 40000)
                ->where('totals.collected_today_receipts', 2)
            );

        // The next day, the open delivery is still listed for the shop.
        $this->travelTo('2026-12-11 09:00');
        $this->get(route('collections.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('date', '2026-12-10')
                ->has('delivered', 0)
                ->where('others.0.customer.name', 'Cafe')
                ->where('others.1.customer.name', 'Shop')
                ->where('others.1.balance', 10000)
                ->where('others.1.earlier.0.id', $this->shopOld->id)
            );
    }

    public function test_a_future_date_shows_today_instead(): void
    {
        $this->actingAs($this->accountant)
            ->get(route('collections.index', ['date' => '2026-12-20']))
            ->assertInertia(fn (Assert $page) => $page->where('date', '2026-12-10'));
    }

    public function test_the_mobile_app_gets_the_same_list(): void
    {
        Sanctum::actingAs($this->accountant);

        $this->getJson('/api/v1/collections')
            ->assertOk()
            ->assertJsonPath('date', '2026-12-09')
            ->assertJsonPath('delivered.0.customer.name', 'Shop')
            ->assertJsonPath('delivered.0.day.outstanding', 36000)
            ->assertJsonPath('others.0.customer.name', 'Cafe');

        $this->getJson('/api/v1/collections?date=2026-12-05')
            ->assertOk()
            ->assertJsonPath('totals.orders', 2);
    }

    public function test_deleting_a_paid_order_moves_its_money_to_the_older_delivery(): void
    {
        $manager = User::factory()->role(UserRole::Manager)->create();
        $itemIds = $this->shopYesterday->items()->pluck('id');
        $this->assertTrue(StockMovement::query()->whereIn('order_item_id', $itemIds)->exists());

        // Yesterday's Rs 56,000 delivery had Rs 20,000 paid to the driver.
        $this->actingAs($manager)
            ->delete(route('orders.destroy', $this->shopYesterday))
            ->assertRedirect();

        $this->assertModelMissing($this->shopYesterday);
        // Its stock comes back.
        $this->assertFalse(StockMovement::query()->whereIn('order_item_id', $itemIds)->exists());
        // Rs 14,000 of it pays off the half-paid 5 Dec delivery; Rs 6,000 is left as an advance.
        $this->assertSame('paid', $this->shopOld->fresh()->paymentStatus());
        $this->assertSame(20000.0, (float) Payment::query()->where('customer_id', $this->shop->id)->where('paid_on', '2026-12-09')->sum('amount'));
        $this->assertSame(6000.0, (float) Payment::query()->where('customer_id', $this->shop->id)->whereNull('order_id')->sum('amount'));
        $this->assertSame(-6000.0, $this->shop->fresh()->balance());
    }

    public function test_an_order_can_be_deleted_through_the_api_but_not_by_the_accountant(): void
    {
        $cafeOrder = Order::query()->where('customer_id', $this->cafe->id)->firstOrFail();

        Sanctum::actingAs($this->accountant);
        $this->deleteJson("/api/v1/orders/{$cafeOrder->id}")->assertForbidden();

        Sanctum::actingAs(User::factory()->role(UserRole::Manager)->create());
        $this->deleteJson("/api/v1/orders/{$cafeOrder->id}")->assertNoContent();

        $this->assertModelMissing($cafeOrder);
        $this->assertSame(0.0, $this->cafe->fresh()->balance());
    }

    public function test_drivers_cannot_open_the_collection_list(): void
    {
        $driver = User::factory()->role(UserRole::Driver)->create();

        $this->actingAs($driver)->get(route('collections.index'))->assertRedirect(route('driver.index'));

        Sanctum::actingAs($driver);
        $this->getJson('/api/v1/collections')->assertForbidden();
    }

    public function test_the_day_summary_puts_delivered_and_received_side_by_side(): void
    {
        $this->actingAs($this->accountant)->post(route('payments.store'), [
            'customer_id' => $this->shop->id,
            'order_id' => $this->shopYesterday->id,
            'amount' => 36000,
            'method' => 'cash',
            'paid_on' => '2026-12-10',
        ]);

        // Day 1: what the driver delivered and took at the door.
        $this->get(route('reports.daily', ['date' => '2026-12-09']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('reports/daily')
                ->where('day.orders', 2)
                ->where('day.sales', 78400)
                ->where('day.at_delivery', 42400)
                ->where('day.by_accountant', 0)
                ->where('day.purchases', 70000)
                ->where('day.gross_profit', 8400)
                ->where('day.expenses', 1000)
                ->where('day.net_profit', 7400)
                // Still unpaid now from that day: the shop paid its delivery in full on day 2.
                ->where('day.unpaid', 0)
                ->where('types.0.poultry_type', 'broiler')
                ->where('types.0.profit', 8400)
                ->where('delivered.totals.sales', 78400)
                ->where('delivered.totals.received', 42400)
                ->where('received.totals.at_delivery', 42400)
                ->where('received.totals.for_same_day', 42400)
                ->where('settlements.driver.settled', false)
                ->where('month.from', '2026-12-01')
                ->where('month.to', '2026-12-10')
                ->has('month.rows', 10)
                ->where('month.totals.sales', 117600)
                ->where('month.totals.received', 92400)
            );

        // Day 2: what the accountant collected, and that it was for day 1.
        $this->get(route('reports.daily', ['date' => '2026-12-10']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('day.sales', 0)
                ->where('day.at_delivery', 0)
                ->where('day.by_accountant', 36000)
                ->where('received.rows.0.customer.name', 'Shop')
                ->where('received.rows.0.source', 'collection')
                ->where('received.rows.0.taken_by', $this->accountant->name)
                ->where('received.rows.0.for.0.kind', 'earlier')
                ->where('received.totals.by_accountant', 36000)
                ->where('received.totals.for_earlier', 36000)
                ->where('customers.totals.received_later', 36000)
            );
    }

    public function test_the_day_summary_takes_off_the_whole_vendor_cost_even_when_not_all_was_sold(): void
    {
        // 10 kg more than was sold: it still has to be paid to the vendor.
        Purchase::query()->where('purchase_date', '2026-12-09')->firstOrFail()
            ->update(['quantity' => 150, 'amount' => 75000]);

        $this->actingAs($this->accountant)
            ->get(route('reports.daily', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('day.sales', 78400)
                ->where('day.purchases', 75000)
                ->where('day.gross_profit', 3400)
                ->where('day.net_profit', 2400)
                ->where('types.0.bought_amount', 75000)
                ->where('types.0.profit', 3400)
            );
    }

    public function test_drivers_cannot_open_the_day_summary(): void
    {
        $driver = User::factory()->role(UserRole::Driver)->create();

        $this->actingAs($driver)->get(route('reports.daily'))->assertRedirect(route('driver.index'));
    }

    public function test_collection_can_be_marked_done_when_customers_paid_only_part(): void
    {
        $this->actingAs($this->accountant);
        $day = ['date' => '2026-12-09'];

        // The shop paid only part: the step shows the money and is not done.
        $this->get(route('settlements.close', $day))->assertInertia(fn (Assert $page) => $page
            ->where('collection.to_receive', 78400)
            ->where('collection.received', 42400)
            ->where('collection.owed', 36000)
            ->where('collection.marked_done', false));

        $this->post(route('settlements.collection.done'), [...$day, 'note' => 'Shop pays on Monday'])->assertRedirect();

        $this->get(route('settlements.close', $day))->assertInertia(fn (Assert $page) => $page
            ->where('collection.marked_done', true)
            ->where('collection.marked_by', $this->accountant->name)
            ->where('collection.note', 'Shop pays on Monday')
            ->where('collection.owed_when_marked', 36000)
            // Nothing is written off: the shop still owes.
            ->where('collection.owed', 36000));

        $this->assertSame(36000.0, $this->shopYesterday->fresh()->outstanding());

        // And it can be opened again.
        $this->post(route('settlements.collection.reopen'), $day)->assertRedirect();
        $this->get(route('settlements.close', $day))->assertInertia(fn (Assert $page) => $page->where('collection.marked_done', false));
    }
}
