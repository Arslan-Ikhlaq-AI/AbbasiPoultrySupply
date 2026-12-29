<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\TripStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PaymentService;
use App\Services\PurchasePlanService;
use App\Services\PurchaseService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The whole working day, driven through the services the web pages and the
 * mobile API both use.
 */
class DailyFlowTest extends TestCase
{
    use RefreshDatabase;

    private function order(Customer $customer, PoultryType $type, float $quantity, float $rate, ?string $date = null): Order
    {
        return app(OrderService::class)->create(
            $customer,
            $date ?? today()->toDateString(),
            [['poultry_type' => $type, 'quantity' => $quantity, 'rate' => $rate]],
        );
    }

    public function test_a_full_day_from_plan_to_stock_return(): void
    {
        $user = User::factory()->create();
        $today = today()->toDateString();
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);
        $stock = app(StockService::class);

        $vendorA = Vendor::factory()->create();
        $vendorB = Vendor::factory()->create();
        $trip = Trip::factory()->create();
        $this->setSellingRates($today);

        // Plan: 500 kg of broiler split between two vendors. Each has a driver and a
        // rate, so both are on the driver's phone at once: nothing to confirm or send.
        $plan = $plans->forDate($today);
        $first = $plans->addItem($plan, $vendorA, PoultryType::Broiler, 300, 520, $trip);
        $second = $plans->addItem($plan, $vendorB, PoultryType::Broiler, 200, 525, $trip);

        $this->assertNotNull($first->sent_at);
        $this->assertNotNull($second->sent_at);
        $this->assertNotNull($plan->fresh()->sent_at);
        $this->assertTrue($plan->fresh()->isConfirmed());
        $this->assertSame(TripStatus::Dispatched, $trip->fresh()->status);

        // Two customers order; both go on the same driver.
        $shop = Customer::factory()->create();
        $hotel = Customer::factory()->create();
        $a = $this->order($shop, PoultryType::Broiler, 280, 560);
        $b = $this->order($hotel, PoultryType::Broiler, 200, 560);
        $orders->assign([$a, $b], $trip, $user);
        $this->assertNotNull($a->fresh()->sent_at);
        $this->assertNotNull($b->fresh()->sent_at);

        // Driver collects from both vendors.
        $plans->collect($first, 300, $user);
        $this->assertSame(OrderStatus::Pending, $a->fresh()->status); // one pickup still waiting
        $plans->collect($second, 198, $user);

        $this->assertSame(OrderStatus::Collected, $a->fresh()->status);
        $this->assertSame(2, Purchase::count());
        $this->assertSame('103950.00', Purchase::where('vendor_id', $vendorB->id)->sole()->amount); // 198 x 525
        $this->assertSame(498.0, $stock->balances()['broiler']['vehicle']);
        $this->assertSame(259950.0, $vendorA->balance() + $vendorB->balance());

        // Deliveries: one full with cash, one partial on credit.
        $orders->start($a->fresh(), $user);
        $a = $orders->deliver($a->fresh(), [], 100000, PaymentMethod::Cash, $user);
        $itemB = $b->items()->sole();
        $b = $orders->deliver($b->fresh(), [$itemB->id => 150], by: $user);

        $this->assertSame(OrderStatus::Delivered, $a->status);
        $this->assertSame('156800.00', $a->total_amount); // 280 x 560
        $this->assertSame(56800.0, $a->outstanding());
        $this->assertSame('partial', $a->paymentStatus());
        $this->assertSame(OrderStatus::PartiallyDelivered, $b->status);
        $this->assertSame('84000.00', $b->total_amount); // 150 x 560
        $this->assertSame(TripStatus::Completed, $trip->fresh()->status);

        // 498 collected - 430 delivered = 68 kg still on the vehicle.
        $this->assertSame(68.0, $stock->tripBalance($trip, PoultryType::Broiler));

        // 60 kg comes back to the shed, the last 8 kg is weight loss.
        $stock->returnToWarehouse(PoultryType::Broiler, 60, $trip, $user);
        $stock->settleTrip($trip, PoultryType::Broiler, 'loss', $user);

        $this->assertSame(['warehouse' => 60.0, 'vehicle' => 0.0], $stock->balances()['broiler']);
        $this->assertTrue($stock->unsettledTripStock($today)->isEmpty());
    }

    public function test_a_collection_pays_the_oldest_deliveries_first_and_keeps_the_rest_outstanding(): void
    {
        $cashier = User::factory()->create();
        $customer = Customer::factory()->create(['opening_balance' => 5000]);
        $orders = app(OrderService::class);

        $old = $this->order($customer, PoultryType::Breeder, 100, 300, today()->subDays(2)->toDateString());
        $new = $this->order($customer, PoultryType::Breeder, 100, 200, today()->subDay()->toDateString());
        $orders->deliver($old);
        $orders->deliver($new);

        $this->assertSame(55000.0, $customer->balance()); // 5,000 + 30,000 + 20,000

        // Customer owes 50,000 on deliveries and pays 30,000.
        $payments = app(PaymentService::class)->collect($customer, 30000, by: $cashier);

        // All of it on the oldest delivery: the old dues wait until earlier deliveries are paid.
        $this->assertCount(1, $payments);
        $this->assertSame(1, $payments->pluck('receipt')->unique()->count());
        $this->assertSame(0.0, $old->fresh()->outstanding());
        $this->assertSame(5000.0, $customer->fresh()->openingOutstanding());
        $this->assertSame(20000.0, $new->fresh()->outstanding());
        $this->assertSame(25000.0, $customer->fresh()->balance());

        $onOrder = $payments->firstWhere('order_id', $old->id);
        $this->assertSame('30000.00', $onOrder->balance_before);
        $this->assertSame('0.00', $onOrder->balance_after);

        // A second collection against the same delivery, with extra kept as advance.
        app(PaymentService::class)->collect($customer, 26000, by: $cashier, order: $new->fresh());

        $this->assertSame(0.0, $new->fresh()->outstanding());
        $this->assertSame(0.0, $old->fresh()->outstanding());
        $this->assertSame('paid', $old->fresh()->paymentStatus());
        $this->assertSame(-1000.0, $customer->fresh()->balance());
        $this->assertSame(1, Payment::where('order_id', $old->id)->count());
        $this->assertSame(0.0, $customer->fresh()->openingOutstanding());
    }

    public function test_a_total_collection_pays_earlier_deliveries_then_old_dues_then_today(): void
    {
        // Rs 10,000 of old dues and Rs 10,000 on each of five days, today included.
        // Expected left on [4 days ago, 3, 2, yesterday, old dues, today] after each payment.
        $cases = [
            25000 => [0.0, 0.0, 5000.0, 10000.0, 10000.0, 10000.0],
            40000 => [0.0, 0.0, 0.0, 0.0, 10000.0, 10000.0],
            45000 => [0.0, 0.0, 0.0, 0.0, 5000.0, 10000.0],
            54000 => [0.0, 0.0, 0.0, 0.0, 0.0, 6000.0],
            61000 => [0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ];

        foreach ($cases as $paid => $left) {
            $customer = Customer::factory()->create(['opening_balance' => 10000]);
            // Today's is entered first, so the order does not come from the ids.
            $orders = collect([0, 4, 3, 2, 1])->mapWithKeys(fn (int $days) => [$days => app(OrderService::class)->deliver(
                $this->order($customer, PoultryType::Breeder, 100, 100, today()->subDays($days)->toDateString()),
            )]);

            $rows = app(PaymentService::class)->collect($customer, $paid);

            $this->assertSame($left, [
                ...array_map(fn (int $days) => $orders[$days]->fresh()->outstanding(), [4, 3, 2, 1]),
                $customer->fresh()->openingOutstanding(),
                $orders[0]->fresh()->outstanding(),
            ], "After Rs {$paid}");
            $this->assertSame((float) $paid, (float) $rows->sum('amount'));
            $this->assertSame(60000.0 - $paid, $customer->fresh()->balance());
        }
    }

    public function test_removing_a_payment_puts_the_amount_back_on_the_delivery(): void
    {
        $customer = Customer::factory()->create();
        $order = app(OrderService::class)->deliver($this->order($customer, PoultryType::Layer, 10, 400));
        $payment = app(PaymentService::class)->collect($customer, 1500, order: $order)->sole();

        app(PaymentService::class)->void($payment);

        $this->assertSame(4000.0, $order->fresh()->outstanding());
        $this->assertSame(4000.0, $customer->fresh()->balance());
    }

    public function test_orders_without_a_driver_are_delivered_from_the_warehouse(): void
    {
        $user = User::factory()->create();
        $stock = app(StockService::class);

        // Special day: buy 1,000 pieces straight into the warehouse.
        app(PurchaseService::class)->stock(Vendor::factory()->create(), PoultryType::Layer, 1000, 350, today()->toDateString(), 'Ramadan stock', $user);
        $this->assertSame(1000.0, $stock->warehouseBalance(PoultryType::Layer));
        $this->assertSame(350.0, $stock->unitCost(PoultryType::Layer));

        $order = $this->order(Customer::factory()->create(), PoultryType::Layer, 40, 400);
        app(OrderService::class)->deliver($order);

        $this->assertSame(960.0, $stock->warehouseBalance(PoultryType::Layer));

        // Reopening the order puts the stock back.
        app(OrderService::class)->reopen($order->fresh());
        $this->assertSame(1000.0, $stock->warehouseBalance(PoultryType::Layer));

        // Manual count with a reason.
        $movement = $stock->adjustTo(PoultryType::Layer, 990, '10 birds died overnight', $user);
        $this->assertSame('-10.00', $movement->warehouse_change);
        $this->assertSame($user->id, $movement->created_by);
        $this->assertNull($stock->adjustTo(PoultryType::Layer, 990, 'recount', $user));
    }

    public function test_business_rules_are_enforced(): void
    {
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);
        $plan = $plans->forDate(today()->toDateString());

        $this->assertThrows(fn () => $plans->confirm($plan), BusinessRuleException::class);

        // No driver yet: it stays off the phones, and the old API "send" says why.
        $item = $plans->addItem($plan, Vendor::factory()->create(), PoultryType::Breeder, 100, 400);
        $this->assertNull($item->sent_at);
        $plans->confirm($plan);
        $this->assertThrows(fn () => $plans->send($plan), BusinessRuleException::class);

        $plans->collect($item, 100);
        $this->assertSame(PickupStatus::Collected, $item->fresh()->status);
        $this->assertSame(100.0, app(StockService::class)->warehouseBalance(PoultryType::Breeder)); // no driver: straight to warehouse
        $this->assertThrows(fn () => $plans->removeItem($item->fresh()), BusinessRuleException::class);

        $plans->undoCollect($item->fresh());
        $this->assertSame(0, Purchase::count());
        $this->assertSame(0.0, app(StockService::class)->warehouseBalance(PoultryType::Breeder));

        $order = $this->order(Customer::factory()->create(), PoultryType::Breeder, 50, 450);
        $this->assertThrows(fn () => $orders->send([$order]), BusinessRuleException::class); // no driver
        $tomorrow = Trip::factory()->create(['trip_date' => today()->addDay()->toDateString()]);
        $this->assertThrows(fn () => $orders->assign([$order], $tomorrow), BusinessRuleException::class);

        $orders->fail($order, 'Shop was closed');
        $this->assertSame(OrderStatus::Failed, $order->fresh()->status);
        $this->assertThrows(fn () => $orders->deliver($order->fresh()), BusinessRuleException::class);
    }
}
