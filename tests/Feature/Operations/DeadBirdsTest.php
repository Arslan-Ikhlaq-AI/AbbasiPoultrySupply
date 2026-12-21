<?php

namespace Tests\Feature\Operations;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\OverallReportService;
use App\Services\PurchasePlanService;
use App\Services\SettlementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * After a delivery the customer calls: some of the birds were dead. They do
 * not pay for those. Not paid yet: the bill is simply lower. Already paid to
 * the driver: the extra money is the customer's credit.
 *
 * Broiler sells at Rs 560 a kg here (stored at 40 kg to the maund); the
 * customer weighs it at 38 kg to the maund, so "9.5 kg dead" is 10 stored kg,
 * Rs 5,600.
 */
class DeadBirdsTest extends TestCase
{
    use RefreshDatabase;

    private User $manager;

    private Customer $shop;

    private Trip $trip;

    protected function setUp(): void
    {
        parent::setUp();

        $this->manager = User::factory()->role(UserRole::Manager)->create();
        $this->shop = Customer::factory()->create(['name' => 'Shop']);
    }

    /** One driver delivers $kg of broiler to the shop on $date; the shop pays the driver $paid in cash. */
    private function deliver(string $date, float $kg, float $paid): Order
    {
        $this->travelTo($date.' 08:00');
        $this->setSellingRates($date);

        $this->trip = Trip::factory()->create(['trip_date' => $date]);
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);

        $plan = $plans->forDate($date);
        $item = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Broiler, $kg, 500, $this->trip);
        $plans->confirm($plan);
        $plans->collect($item, $kg);

        $order = $orders->create($this->shop, $date, [['poultry_type' => PoultryType::Broiler, 'quantity' => $kg, 'rate' => 560]]);
        $orders->assign([$order], $this->trip);

        return $orders->deliver($order->fresh(), [], $paid, PaymentMethod::Cash);
    }

    /** The office writes down what the customer said on the phone. */
    private function reportDead(Order $order, float $kg, ?User $as = null)
    {
        return $this->actingAs($as ?? $this->manager)->post(route('orders.dead', $order), [
            'items' => [['id' => $order->items->first()->id, 'dead_quantity' => $kg]],
            'note' => 'Called at 4 pm',
        ]);
    }

    public function test_dead_birds_come_off_a_bill_that_is_not_paid_yet(): void
    {
        $order = $this->deliver('2026-12-09', 100, 0);
        $movements = StockMovement::query()->count();

        $this->travelTo('2026-12-10 09:00');
        $this->reportDead($order, 9.5)->assertRedirect();

        $order->refresh();
        $this->assertSame(50400.0, (float) $order->total_amount);
        $this->assertSame(50400.0, $order->outstanding());
        $this->assertSame(5600.0, $order->deadAmount());
        $this->assertSame(10.0, (float) $order->items->first()->dead_quantity);
        $this->assertSame('Called at 4 pm', $order->dead_note);
        $this->assertSame(50400.0, $this->shop->balance());
        // The birds had already left the vehicle: stock does not move.
        $this->assertSame($movements, StockMovement::query()->count());

        // The accountant sees the lower bill, and why it is lower.
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create())
            ->get(route('collections.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('delivered.0.orders.0.total', 50400)
                ->where('delivered.0.orders.0.deducted', 5600)
                ->where('delivered.0.orders.0.dead_note', 'Called at 4 pm')
                ->where('delivered.0.orders.0.items.0.dead_weight', 9.5)
                ->where('delivered.0.orders.0.outstanding', 50400)
                ->where('delivered.0.day.deducted', 5600)
                ->where('totals.deducted', 5600)
                ->where('totals.day_outstanding', 50400)
                ->etc());
    }

    public function test_money_already_paid_to_the_driver_becomes_the_customers_credit(): void
    {
        $order = $this->deliver('2026-12-09', 100, 56000);
        $driver = $this->trip->driver;

        $this->reportDead($order, 9.5)->assertRedirect();

        $order->refresh();
        $this->assertSame(50400.0, (float) $order->total_amount);
        $this->assertSame(50400.0, (float) $order->paid_amount);
        $this->assertSame('paid', $order->paymentStatus());
        // The shop has Rs 5,600 with us.
        $this->assertSame(-5600.0, $this->shop->balance());

        // No money was added or lost: the driver's receipt is still Rs 56,000.
        $this->assertSame(56000.0, (float) Payment::query()->sum('amount'));
        $this->assertSame(1, Payment::query()->distinct()->count('receipt'));
        $this->assertSame(5600.0, (float) Payment::query()->whereNull('order_id')->sum('amount'));

        $report = app(SettlementService::class)->driverReport('2026-12-09');
        $this->assertSame(56000.0, $report['drivers'][0]['deliveries'][0]['received']);
        $this->assertSame(50400.0, $report['drivers'][0]['deliveries'][0]['total']);

        $overall = collect(app(OverallReportService::class)->report('2026-12-09', '2026-12-09')['drivers']['rows'] ?? [])
            ->firstWhere('name', $driver->name);
        $this->assertSame(56000.0, (float) ($overall['collected'] ?? 0));

        // The next delivery: the credit comes off it by itself.
        $next = $this->deliver('2026-12-10', 50, 0);

        $this->assertSame(28000.0, (float) $next->total_amount);
        $this->assertSame(5600.0, (float) $next->fresh()->paid_amount);
        $this->assertSame(22400.0, $next->fresh()->outstanding());
        $this->assertSame(22400.0, $this->shop->balance());

        // That driver took nothing at the door.
        $report = app(SettlementService::class)->driverReport('2026-12-10');
        $this->assertSame(0.0, $report['drivers'][0]['deliveries'][0]['received']);

        $this->travelTo('2026-12-11 09:00');
        $this->actingAs($this->manager)
            ->get(route('collections.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('delivered.0.orders.0.paid_credit', 5600)
                ->where('delivered.0.orders.0.paid_driver', 0)
                ->where('delivered.0.orders.0.outstanding', 22400)
                ->where('delivered.0.day.status', 'partial')
                ->etc());
    }

    public function test_the_credit_pays_an_older_unpaid_delivery_first(): void
    {
        $old = $this->deliver('2026-12-05', 50, 0);
        $order = $this->deliver('2026-12-09', 100, 56000);

        $this->reportDead($order, 9.5)->assertRedirect();

        $this->assertSame(5600.0, (float) $old->fresh()->paid_amount);
        $this->assertSame(22400.0, $old->fresh()->outstanding());
        $this->assertSame(22400.0, $this->shop->balance());

        // The driver of 5 Dec took nothing: the money was taken on 9 Dec.
        $report = app(SettlementService::class)->driverReport('2026-12-05');
        $this->assertSame(0.0, $report['drivers'][0]['deliveries'][0]['received']);
        $report = app(SettlementService::class)->driverReport('2026-12-09');
        $this->assertSame(56000.0, $report['drivers'][0]['deliveries'][0]['received']);
    }

    public function test_writing_zero_puts_the_bill_back(): void
    {
        $order = $this->deliver('2026-12-09', 100, 56000);

        $this->reportDead($order, 9.5);
        $this->reportDead($order, 0)->assertRedirect();

        $order->refresh();
        $this->assertSame(56000.0, (float) $order->total_amount);
        $this->assertSame(56000.0, (float) $order->paid_amount);
        $this->assertSame(0.0, $order->deadAmount());
        $this->assertNull($order->dead_note);
        $this->assertSame(0.0, $this->shop->balance());
        $this->assertSame(56000.0, (float) Payment::query()->sum('amount'));
    }

    public function test_everything_dead_leaves_nothing_to_pay_and_the_driver_keeps_the_cash_count(): void
    {
        $order = $this->deliver('2026-12-09', 100, 20000);

        // 95 kg on the customer's scale is all 2.5 maund.
        $this->reportDead($order, 95)->assertRedirect();

        $order->refresh();
        $this->assertSame(0.0, (float) $order->total_amount);
        $this->assertSame(0.0, (float) $order->paid_amount);
        $this->assertSame(-20000.0, $this->shop->balance());

        $report = app(SettlementService::class)->driverReport('2026-12-09');
        $this->assertSame(20000.0, $report['drivers'][0]['deliveries'][0]['received']);
    }

    public function test_more_cannot_be_dead_than_was_delivered(): void
    {
        $order = $this->deliver('2026-12-09', 100, 0);

        $this->reportDead($order, 96);

        $this->assertSame(56000.0, (float) $order->fresh()->total_amount);
    }

    public function test_only_a_delivered_order_can_have_dead_birds(): void
    {
        $this->setSellingRates('2026-12-09');
        $order = app(OrderService::class)->create($this->shop, '2026-12-09', [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 560]]);

        $this->reportDead($order, 9.5);

        $this->assertSame(0.0, (float) $order->items()->first()->dead_quantity);
    }

    public function test_the_accountant_may_write_it_down_but_a_driver_may_not(): void
    {
        $order = $this->deliver('2026-12-09', 100, 0);

        // A driver is sent away to their own screen; the bill does not change.
        $this->reportDead($order, 9.5, User::factory()->role(UserRole::Driver)->create());
        $this->assertSame(56000.0, (float) $order->fresh()->total_amount);

        $this->reportDead($order, 9.5, User::factory()->role(UserRole::Accountant)->create())->assertRedirect();
        $this->assertSame(50400.0, (float) $order->fresh()->total_amount);
    }

    private function reportDeadByHand(Order $order, float $kg, float $amount)
    {
        return $this->actingAs($this->manager)->post(route('orders.dead', $order), [
            'items' => [['id' => $order->items->first()->id, 'dead_quantity' => $kg, 'dead_amount' => $amount]],
        ]);
    }

    public function test_the_price_of_the_dead_birds_can_be_typed_by_hand(): void
    {
        $order = $this->deliver('2026-12-09', 100, 56000);

        // By the rate it would be Rs 5,600; the office agreed on Rs 5,000.
        $this->reportDeadByHand($order, 9.5, 5000)->assertSessionHasNoErrors()->assertRedirect();

        $order->refresh();
        $this->assertSame(51000.0, (float) $order->total_amount);
        $this->assertSame(5000.0, $order->deadAmount());
        $this->assertSame(10.0, (float) $order->items->first()->dead_quantity);
        $this->assertSame(-5000.0, $this->shop->balance());

        // A new rate changes the bill, not what was typed for the dead birds.
        app(OrderService::class)->updateRates($order, [$order->items->first()->id => 500]);
        $this->assertSame(45000.0, (float) $order->fresh()->total_amount);

        // Saved without an amount: by the rate again.
        $this->reportDead($order->fresh(), 9.5);
        $order->refresh();
        $this->assertNull($order->items->first()->manual_dead_amount);
        $this->assertSame(45000.0, (float) $order->total_amount);
        $this->assertSame(5000.0, $order->deadAmount());
    }

    public function test_the_typed_price_comes_off_a_bill_typed_by_hand(): void
    {
        $order = $this->deliver('2026-12-09', 100, 0);
        app(OrderService::class)->setBill($order, 50000);

        $this->reportDeadByHand($order->fresh(), 9.5, 3000)->assertSessionHasNoErrors();

        $order->refresh();
        $this->assertSame(47000.0, (float) $order->total_amount);
        $this->assertSame(3000.0, $order->deadAmount());
        $this->assertSame(500.0, $order->billedRate($order->items->first()));
    }

    public function test_a_typed_price_needs_a_weight_and_cannot_be_more_than_the_bill(): void
    {
        $order = $this->deliver('2026-12-09', 100, 0);

        $this->reportDeadByHand($order, 0, 5000);
        $this->reportDeadByHand($order, 9.5, 56001);

        $order->refresh();
        $this->assertSame(56000.0, (float) $order->total_amount);
        $this->assertSame(0.0, $order->deadAmount());
    }
}
