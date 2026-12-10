<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\Order;
use App\Models\User;
use App\Services\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * A customer's usual discount: set on the customer page, filled into new orders,
 * and still changeable (or removable) on each order.
 */
class CustomerDiscountTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->create());
        $this->setSellingRates();
    }

    private function discountedCustomer(): Customer
    {
        return Customer::factory()->create([
            'broiler_discount' => 50, 'broiler_discount_unit' => 'maund',
            'breeder_discount' => 2, 'breeder_discount_unit' => 'kg',
            'layer_discount' => 3,
        ]);
    }

    public function test_the_usual_discount_is_saved_from_the_customer_page(): void
    {
        $this->get(route('customers.create'))->assertInertia(fn (Assert $page) => $page
            ->component('customers/form')
            ->where('customer', null)
            ->where('sellingRates.broiler.rate', 560));

        $this->post(route('customers.store'), [
            'name' => 'Grill House', 'phone' => '0300 1234567',
            'broiler_discount' => '50', 'broiler_discount_unit' => 'maund',
            'breeder_discount' => '', 'breeder_discount_unit' => 'kg',
            'layer_discount' => '1.5',
        ])->assertRedirect(route('customers.show', Customer::sole()));

        $customer = Customer::sole();
        $this->assertSame(['amount' => 50.0, 'unit' => 'maund', 'per_base' => 1.25], $customer->discounts()['broiler']);
        $this->assertSame(0.0, $customer->discountFor(PoultryType::Breeder));
        $this->assertSame(['amount' => 1.5, 'unit' => 'piece', 'per_base' => 1.5], $customer->discounts()['layer']);

        $this->get(route('customers.edit', $customer))->assertInertia(fn (Assert $page) => $page
            ->component('customers/form')
            ->where('customer.discounts.broiler.amount', 50)
            ->where('customer.discounts.broiler.unit', 'maund'));

        // Taking the discount off again.
        $this->put(route('customers.update', $customer), ['name' => 'Grill House', 'phone' => '0300 1234567', 'broiler_discount' => ''])
            ->assertRedirect(route('customers.show', $customer));
        $this->assertSame(0.0, $customer->fresh()->discountFor(PoultryType::Broiler));
    }

    public function test_a_bad_discount_is_refused(): void
    {
        $this->post(route('customers.store'), [
            'name' => 'Grill House', 'phone' => '0300 1234567',
            'broiler_discount' => '-5', 'breeder_discount_unit' => 'ton',
        ])->assertSessionHasErrors(['broiler_discount', 'breeder_discount_unit']);

        $this->assertSame(0, Customer::count());
    }

    public function test_a_new_order_starts_with_the_usual_discount_and_it_can_be_changed_or_removed(): void
    {
        $customer = $this->discountedCustomer();

        $this->get(route('orders.create', ['customer' => $customer->id]))->assertInertia(fn (Assert $page) => $page
            ->where('customers.0.discounts.broiler.per_base', 1.25)
            ->where('usualDiscounts', null));

        // The form sends what is in the boxes: here the broiler discount kept, the layer one removed.
        $this->post(route('orders.store'), [
            'customer_id' => $customer->id,
            'delivery_date' => today()->toDateString(),
            'items' => [
                ['poultry_type' => 'broiler', 'quantity' => '400', 'unit' => 'kg', 'rate' => '', 'discount' => '1.25'],
                ['poultry_type' => 'layer', 'quantity' => '10', 'unit' => 'piece', 'rate' => '', 'discount' => ''],
            ],
        ])->assertRedirect();

        $order = Order::sole();
        $this->assertSame(['broiler' => '1.2500', 'layer' => '0.0000'], $order->items->pluck('discount', 'poultry_type.value')->all());
        // 400 x (560 - 1.25) + 10 x 400
        $this->assertSame(227500.0, $order->estimatedAmount());

        $this->get(route('orders.edit', $order))->assertInertia(fn (Assert $page) => $page
            ->where('usualDiscounts.layer.amount', 3));
    }

    public function test_orders_that_do_not_say_a_discount_get_the_usual_one(): void
    {
        $customer = $this->discountedCustomer();

        // As a WhatsApp or app order arrives: no discount given.
        $order = app(OrderService::class)->create($customer, today()->toDateString(), [
            ['poultry_type' => PoultryType::Broiler, 'quantity' => 400.0],
            ['poultry_type' => PoultryType::Breeder, 'quantity' => 100.0],
            // A usual discount above the rate stops at the rate.
            ['poultry_type' => PoultryType::Layer, 'quantity' => 10.0, 'rate' => 2.0],
        ]);

        $this->assertSame(['broiler' => '1.2500', 'breeder' => '2.0000', 'layer' => '2.0000'], $order->items->pluck('discount', 'poultry_type.value')->all());

        // The same through the API without a discount field.
        $this->postJson(route('api.orders.store'), [
            'customer_id' => $customer->id,
            'delivery_date' => today()->toDateString(),
            'items' => [['poultry_type' => 'breeder', 'quantity' => 50]],
        ])->assertCreated()->assertJsonPath('data.items.0.discount', 2);
    }
}
