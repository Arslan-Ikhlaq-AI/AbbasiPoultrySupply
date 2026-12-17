<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\Order;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\User;
use App\Services\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Orders made before the day's selling rate is set, and discounts on orders.
 */
class OrderRateAndDiscountTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->create());
    }

    public function test_an_order_made_before_todays_rate_waits_and_cannot_go_to_a_driver(): void
    {
        $today = today()->toDateString();
        SellingRate::create(['rate_date' => today()->subDay()->toDateString(), 'poultry_type' => 'broiler', 'rate' => 540]);
        $trip = Trip::factory()->create();

        $this->post(route('orders.store'), [
            'customer_id' => Customer::factory()->create()->id,
            'delivery_date' => $today,
            'items' => [['poultry_type' => 'broiler', 'quantity' => '100', 'unit' => 'kg', 'rate' => '']],
        ])->assertRedirect(route('orders.index', ['date' => $today]));

        // Yesterday's rate is used for now, and the list marks the order.
        $order = Order::sole();
        $this->assertSame('540.0000', $order->items->sole()->rate);
        $this->assertTrue($order->ratePending());

        $this->get(route('orders.index'))->assertInertia(fn (Assert $page) => $page
            ->where('orders.0.rate_pending', true)
            ->where('summary.rate_pending', 1)
            ->where('sellingRates.broiler.is_set', false)
            ->where('sellingRates.broiler.rate', 540));

        // Not to a driver, from the orders page or from the assignments page.
        $this->post(route('orders.assign'), ['order_ids' => [$order->id], 'trip_id' => $trip->id])
            ->assertSessionHas('inertia.flash_data.toast.type', 'error');
        $this->post(route('assignments.assign', $trip), ['order_ids' => [$order->id]]);
        $this->assertNull($order->fresh()->trip_id);

        // Taking orders back from a driver is still allowed.
        app(OrderService::class)->assign([$order], null);

        // Once today's rate is set the order follows it and may be given out.
        $this->post(route('orders.selling-rate'), ['rate_date' => $today, 'poultry_type' => 'broiler', 'rate' => 560]);
        $this->assertSame('560.0000', $order->items()->sole()->rate);
        $this->assertFalse($order->fresh()->ratePending());

        $this->post(route('orders.assign'), ['order_ids' => [$order->id], 'trip_id' => $trip->id])->assertRedirect();
        $this->assertSame($trip->id, $order->fresh()->trip_id);
    }

    public function test_every_type_on_the_order_needs_its_own_rate_for_the_day(): void
    {
        $this->setSellingRates(rates: ['broiler' => 560]);

        $order = Order::factory()->withItem(PoultryType::Broiler)->withItem(PoultryType::Layer, 20, 400)->create();
        $this->assertTrue($order->ratePending());
        $this->assertTrue(Order::query()->withRatePending()->find($order->id)->ratePending());

        $this->setSellingRates(rates: ['layer' => 400]);
        $this->assertFalse($order->fresh()->ratePending());
        $this->assertFalse(Order::query()->withRatePending()->find($order->id)->ratePending());

        // Finished orders are never waiting.
        $old = Order::factory()->withItem()->create(['delivery_date' => today()->subWeek()->toDateString(), 'status' => OrderStatus::Delivered]);
        $this->assertFalse($old->ratePending());
    }

    public function test_a_discount_per_kg_comes_off_the_order_and_the_bill(): void
    {
        $today = today()->toDateString();
        $this->setSellingRates($today);
        $customer = Customer::factory()->create();

        $this->post(route('orders.store'), [
            'customer_id' => $customer->id,
            'delivery_date' => $today,
            'items' => [
                ['poultry_type' => 'broiler', 'quantity' => '100', 'unit' => 'kg', 'rate' => '', 'discount' => '10'],
                ['poultry_type' => 'layer', 'quantity' => '20', 'unit' => 'piece', 'rate' => '400', 'discount' => ''],
            ],
        ])->assertSessionHasNoErrors();

        $order = Order::sole();
        [$broiler, $layer] = $order->items->all();
        $this->assertSame('10.0000', $broiler->discount);
        $this->assertSame('0.0000', $layer->discount);
        // 100 x (560 - 10) + 20 x 400
        $this->assertSame(63000.0, $order->estimatedAmount());
        $this->assertSame(1000.0, $order->discountAmount());

        $this->get(route('orders.index'))->assertInertia(fn (Assert $page) => $page
            ->where('orders.0.items.0.discount', 10)
            ->where('orders.0.items.0.net_rate', 550)
            ->where('orders.0.discount_amount', 1000));

        // The bill is worked out on what was delivered, less the discount.
        app(OrderService::class)->deliver($order->fresh(), [$broiler->id => 90]);
        $order->refresh();
        $this->assertSame('49500.00', $order->items[0]->amount);
        $this->assertSame('57500.00', $order->total_amount);
        $this->assertSame(900.0, $order->discountAmount());

        // Changing the rate later can change the discount too.
        $this->post(route('orders.rates', $order), ['items' => [
            ['id' => $broiler->id, 'rate' => '560', 'discount' => '20'],
            ['id' => $layer->id, 'rate' => '400'],
        ]])->assertRedirect();
        // 90 x (560 - 20) + 20 x 400
        $this->assertSame('48600.00', $order->items()->find($broiler->id)->amount);
        $this->assertSame('56600.00', $order->fresh()->total_amount);
    }

    public function test_a_discount_cannot_be_more_than_the_rate(): void
    {
        $this->setSellingRates();

        $this->post(route('orders.store'), [
            'customer_id' => Customer::factory()->create()->id,
            'delivery_date' => today()->toDateString(),
            'items' => [['poultry_type' => 'breeder', 'quantity' => '10', 'unit' => 'kg', 'rate' => '450', 'discount' => '500']],
        ])->assertSessionHas('inertia.flash_data.toast.type', 'error');
        $this->assertSame(0, Order::count());

        $this->post(route('orders.store'), [
            'customer_id' => Customer::factory()->create()->id,
            'delivery_date' => today()->toDateString(),
            'items' => [['poultry_type' => 'breeder', 'quantity' => '10', 'unit' => 'kg', 'discount' => '-5']],
        ])->assertSessionHasErrors('items.0.discount');
    }

    public function test_the_order_form_opens_for_new_and_open_orders_only(): void
    {
        $customer = Customer::factory()->create();
        SellingRate::create(['rate_date' => today()->subDay()->toDateString(), 'poultry_type' => 'breeder', 'rate' => 440]);

        $this->get(route('orders.create', ['customer' => $customer->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('orders/form')
                ->where('order', null)
                ->where('customerId', $customer->id)
                ->where('sellingRates.breeder.rate', 440)
                ->where('sellingRates.breeder.is_set', false)
                ->where('sellingRates.layer.rate', null)
                ->has('customers', 1));

        $order = Order::factory()->withItem()->create();
        $this->get(route('orders.edit', $order))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('orders/form')->where('order.id', $order->id));

        $order->update(['status' => OrderStatus::Delivered]);
        $this->get(route('orders.edit', $order))->assertRedirect(route('orders.index', ['date' => $order->delivery_date]));
    }

    public function test_a_customer_with_an_order_made_today_is_not_offered_for_a_new_order(): void
    {
        $tomorrow = today()->addDay()->toDateString();
        $madeToday = Customer::factory()->create(['name' => 'Al Medina Store']);
        $madeYesterday = Customer::factory()->create(['name' => 'Bismillah Chicken']);
        $cancelled = Customer::factory()->create(['name' => 'City Poultry']);
        $none = Customer::factory()->create(['name' => 'Data Meat Shop']);

        Order::factory()->for($madeToday)->create(['delivery_date' => $tomorrow]);
        // Delivered today, but made yesterday: can order again.
        Order::factory()->for($madeYesterday)->create(['delivery_date' => today()->toDateString(), 'created_at' => today()->subMinute()]);
        Order::factory()->for($cancelled)->create(['delivery_date' => $tomorrow, 'status' => OrderStatus::Cancelled]);

        $listed = fn (array $ids) => fn (Assert $page) => $page
            ->where('customers', fn ($customers) => collect($customers)->pluck('id')->all() === $ids);

        $this->get(route('orders.create'))
            ->assertInertia($listed([$madeYesterday->id, $cancelled->id, $none->id]));

        // The next day everyone is back.
        $this->travel(1)->days();
        $this->get(route('orders.create'))
            ->assertInertia($listed([$madeToday->id, $madeYesterday->id, $cancelled->id, $none->id]));
    }
}
