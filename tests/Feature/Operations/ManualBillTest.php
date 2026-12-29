<?php

namespace Tests\Feature\Operations;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Trip;
use App\Models\User;
use App\Services\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** The office types the bill of an order by hand, before, at or after the delivery. */
class ManualBillTest extends TestCase
{
    use RefreshDatabase;

    private User $manager;

    private Customer $shop;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-09 08:00');
        $this->setSellingRates('2026-12-09');
        $this->manager = User::factory()->role(UserRole::Manager)->create();
        $this->shop = Customer::factory()->create();
    }

    /** 100 kg broiler at 500 and 100 layers at 300: Rs 80,000 by the rates. */
    private function order(): Order
    {
        return app(OrderService::class)->create($this->shop, '2026-12-09', [
            ['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 500],
            ['poultry_type' => PoultryType::Layer, 'quantity' => 100, 'rate' => 300],
        ])->fresh();
    }

    private function setBill(Order $order, ?float $amount)
    {
        return $this->actingAs($this->manager)->post(route('orders.bill', $order), [
            'manual_bill' => $amount === null ? '0' : '1',
            'bill_amount' => $amount,
        ]);
    }

    public function test_the_bill_can_be_typed_in_the_delivered_pop_up(): void
    {
        $order = $this->order();

        $this->actingAs($this->manager)->post(route('orders.deliver', $order), [
            'manual_bill' => '1', 'bill_amount' => '70000', 'amount_collected' => '20000', 'method' => 'cash',
        ])->assertSessionHasNoErrors()->assertRedirect();

        $order->refresh();
        $this->assertSame(70000.0, (float) $order->total_amount);
        $this->assertSame(50000.0, $order->outstanding());
        // Shared over the lines by what they are worth, so the reports add up.
        $this->assertSame([43750.0, 26250.0], $order->items->map(fn ($i) => (float) $i->amount)->all());
    }

    public function test_the_amount_is_needed_when_typing_it_by_hand(): void
    {
        $order = $this->order();

        $this->actingAs($this->manager)->post(route('orders.deliver', $order), ['manual_bill' => '1', 'bill_amount' => ''])
            ->assertSessionHasErrors('bill_amount');
        $this->assertTrue($order->fresh()->status->isOpen());
    }

    public function test_a_bill_set_before_delivery_is_the_one_the_customer_gets(): void
    {
        $order = $this->order();
        $this->setBill($order, 75000)->assertSessionHasNoErrors();

        $this->get(route('orders.index', ['date' => '2026-12-09']))->assertInertia(fn (Assert $page) => $page
            ->where('orders.0.manual_amount', 75000)
            ->where('orders.0.estimated_amount', 75000)
            ->where('orders.0.rate_amount', 80000)
            ->etc());

        // The driver delivers without saying anything about the bill.
        app(OrderService::class)->deliver($order->fresh());

        $this->assertSame(75000.0, (float) $order->fresh()->total_amount);
    }

    public function test_a_driver_can_type_the_bill_only_while_delivering(): void
    {
        $order = $this->order();
        $trip = Trip::factory()->create(['trip_date' => '2026-12-09']);
        $user = User::factory()->role(UserRole::Driver)->create();
        $trip->driver->update(['user_id' => $user->id]);
        app(OrderService::class)->assign([$order], $trip);
        $this->fillVehicle($trip, PoultryType::Broiler, 100);
        $this->fillVehicle($trip, PoultryType::Layer, 100);

        $this->actingAs($user)->post(route('driver.deliver', $order), ['manual_bill' => '1', 'bill_amount' => '70000'])
            ->assertSessionHasNoErrors();
        $this->assertSame(70000.0, (float) $order->fresh()->total_amount);

        $this->post(route('orders.bill', $order), ['manual_bill' => '1', 'bill_amount' => '100']);
        $this->assertSame(70000.0, (float) $order->fresh()->total_amount);
    }

    public function test_lowering_a_paid_bill_after_delivery_gives_the_customer_credit(): void
    {
        $order = app(OrderService::class)->deliver($this->order(), [], 80000, PaymentMethod::Cash);

        $this->setBill($order, 72000)->assertSessionHasNoErrors();

        $order->refresh();
        $this->assertSame(72000.0, (float) $order->total_amount);
        $this->assertSame('paid', $order->paymentStatus());
        $this->assertSame(-8000.0, $this->shop->fresh()->balance());
        $this->assertSame(80000.0, (float) Payment::query()->sum('amount'));

        // Back to the rate: the credit pays the bill again.
        $this->setBill($order, null);
        $order->refresh();
        $this->assertNull($order->manual_amount);
        $this->assertSame(80000.0, (float) $order->total_amount);
        $this->assertSame(0.0, $order->outstanding());
    }

    public function test_dead_birds_come_off_a_typed_bill(): void
    {
        $order = app(OrderService::class)->deliver($this->order(), bill: 70000.0);
        $layer = $order->items->firstWhere('poultry_type', PoultryType::Layer);

        // 10 of 100 layers: a tenth of their Rs 26,250.
        app(OrderService::class)->reportDead($order, [$layer->id => 10]);

        $order->refresh();
        $this->assertSame(67375.0, (float) $order->total_amount);
        $this->assertSame(2625.0, $order->deadAmount());
        $this->assertSame(262.5, $order->billedRate($layer->fresh()));
    }
}
