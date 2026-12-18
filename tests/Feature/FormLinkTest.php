<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\RateSource;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Order;
use App\Models\User;
use App\Models\Vendor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Each vendor and customer has their own form link: vendors send the day's
 * rate and farm, customers place an order for the day they choose.
 */
class FormLinkTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_vendor_sends_rates_and_farm_from_their_link(): void
    {
        $vendor = Vendor::factory()->create();
        $url = $vendor->formUrl();

        $this->get($url)->assertOk()->assertInertia(fn ($page) => $page
            ->component('public/vendor-rate')
            ->where('vendor.name', $vendor->name));

        $date = today()->addDay()->toDateString();

        $this->post($url, [
            'date' => $date,
            'rates' => [
                'broiler' => ['rate' => '20800', 'quantity' => '1500'],
                'breeder' => ['rate' => '', 'quantity' => ''],
                'layer' => ['rate' => '350', 'quantity' => ''],
            ],
            'farm_name' => 'Al-Noor Farm',
            'farm_address' => 'Sheikhupura Road',
            'farm_phone' => '0300 1234567',
        ])->assertRedirect($url);

        $broiler = DailyRate::query()->where('poultry_type', PoultryType::Broiler)->sole();
        $this->assertSame(520.0, (float) $broiler->rate); // 20,800 per maund
        $this->assertSame(1500, $broiler->quantity);
        $this->assertSame($date, $broiler->settlement_date);
        $this->assertSame(today()->toDateString(), $broiler->rate_date);
        $this->assertSame(RateSource::Form, $broiler->source);
        $this->assertSame('923001234567', $broiler->farm_phone);

        $this->assertSame(350.0, (float) DailyRate::query()->where('poultry_type', PoultryType::Layer)->sole()->rate);
        $this->assertSame(2, DailyRate::count());
    }

    public function test_a_vendor_must_give_a_rate_and_the_farm(): void
    {
        $url = Vendor::factory()->create()->formUrl();

        $this->post($url, [
            'date' => today()->toDateString(),
            'rates' => ['broiler' => ['rate' => '']],
        ])->assertSessionHasErrors(['rates', 'farm_name', 'farm_address']);

        $this->assertSame(0, DailyRate::count());
    }

    public function test_a_wrong_or_inactive_link_is_not_found(): void
    {
        $this->get('/rate/'.str_repeat('x', 32))->assertNotFound();
        $this->get('/order/'.str_repeat('x', 32))->assertNotFound();
        $this->get(Vendor::factory()->inactive()->create()->formUrl())->assertNotFound();
    }

    public function test_a_customer_orders_for_the_day_they_choose(): void
    {
        $customer = Customer::factory()->create();
        $url = $customer->formUrl();

        $this->get($url)->assertOk()->assertInertia(fn ($page) => $page->component('public/customer-order'));

        $date = today()->addDays(3)->toDateString();

        $this->post($url, [
            'date' => $date,
            'quantities' => ['broiler' => '5', 'breeder' => '', 'layer' => '30'],
            'note' => 'Before 10 am',
        ])->assertRedirect($url);

        $order = Order::with('items')->sole();
        $this->assertSame($date, $order->delivery_date instanceof \DateTimeInterface ? $order->delivery_date->format('Y-m-d') : (string) $order->delivery_date);
        $this->assertSame('link', $order->source);
        $this->assertSame(OrderStatus::Pending, $order->status);
        $this->assertSame('Before 10 am', $order->note);
        $this->assertSame(200.0, (float) $order->items->firstWhere('poultry_type', PoultryType::Broiler)->quantity); // 5 maund
        $this->assertSame(30.0, (float) $order->items->firstWhere('poultry_type', PoultryType::Layer)->quantity);

        // Pressing the button twice keeps one order.
        $this->post($url, ['date' => $date, 'quantities' => ['broiler' => '5', 'layer' => '30']]);
        $this->assertSame(1, Order::count());
    }

    public function test_a_customer_has_one_order_per_day_and_can_change_it(): void
    {
        $customer = Customer::factory()->create();
        $url = $customer->formUrl();
        $date = today()->addDay()->toDateString();

        $this->post($url, ['date' => $date, 'quantities' => ['broiler' => '5', 'layer' => '30']]);
        $order = Order::sole();

        // The form shows the order for that day, ready to change.
        $this->get($url)->assertInertia(fn ($page) => $page
            ->where('orders.0.editable', true)
            ->where('orders.0.items.0.trade_quantity', 5));

        // Sending again for the same day changes the same order.
        $this->post($url, ['date' => $date, 'quantities' => ['broiler' => '8'], 'note' => 'Early'])
            ->assertRedirect($url)
            ->assertSessionHasNoErrors();

        $this->assertSame(1, Order::count());
        $order->refresh()->load('items');
        $this->assertSame('Early', $order->note);
        $this->assertCount(1, $order->items);
        $this->assertSame(320.0, (float) $order->items->first()->quantity); // 8 maund

        // Another day is a new order.
        $this->post($url, ['date' => today()->addDays(2)->toDateString(), 'quantities' => ['layer' => '10']]);
        $this->assertSame(2, Order::count());

        // Once it is on the way, it cannot be changed from the link.
        $order->update(['status' => OrderStatus::InTransit]);
        $this->post($url, ['date' => $date, 'quantities' => ['broiler' => '1']])->assertSessionHasErrors('date');
        $this->assertSame(320.0, (float) $order->items()->first()->quantity);
        $this->assertSame(2, Order::count());
    }

    public function test_a_vendor_has_one_rate_per_day_and_can_change_it(): void
    {
        $vendor = Vendor::factory()->create();
        $url = $vendor->formUrl();
        $date = today()->addDay()->toDateString();
        $farm = ['farm_name' => 'Al-Noor Farm', 'farm_address' => 'Sheikhupura Road'];

        $this->post($url, ['date' => $date, 'rates' => [
            'broiler' => ['rate' => '20800'],
            'layer' => ['rate' => '350'],
        ], ...$farm]);
        $this->assertSame(2, DailyRate::count());

        // Sent again for the same day: broiler changes, layer was cleared so it goes.
        $this->post($url, ['date' => $date, 'rates' => [
            'broiler' => ['rate' => '21000'],
            'layer' => ['rate' => ''],
        ], ...$farm])->assertSessionHasNoErrors();

        $broiler = DailyRate::sole();
        $this->assertSame(PoultryType::Broiler, $broiler->poultry_type);
        $this->assertSame(525.0, (float) $broiler->rate); // 21,000 per maund

        // A rate we already chose to buy stays, even if cleared.
        $broiler->update(['is_selected' => true]);
        $this->post($url, ['date' => $date, 'rates' => ['layer' => ['rate' => '360']], ...$farm]);
        $this->assertSame(2, DailyRate::count());
    }

    public function test_a_customer_cannot_order_for_a_past_day_or_nothing(): void
    {
        $url = Customer::factory()->create()->formUrl();

        $this->post($url, [
            'date' => today()->subDay()->toDateString(),
            'quantities' => ['broiler' => '5'],
        ])->assertSessionHasErrors('date');

        $this->post($url, [
            'date' => today()->toDateString(),
            'quantities' => ['broiler' => ''],
        ])->assertSessionHasErrors('quantities');

        $this->assertSame(0, Order::count());
    }

    public function test_the_office_can_make_a_new_link(): void
    {
        $this->actingAs(User::factory()->create());
        $vendor = Vendor::factory()->create();
        $old = $vendor->formUrl();

        $this->post(route('vendors.form-link', $vendor))->assertRedirect();

        $this->get($old)->assertNotFound();
        $this->get($vendor->fresh()->formUrl())->assertOk();
    }

    public function test_the_token_is_never_in_json(): void
    {
        $this->assertArrayNotHasKey('form_token', Vendor::factory()->create()->toArray());
        $this->assertArrayNotHasKey('form_token', Customer::factory()->create()->toArray());
    }
}
