<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Expense;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PaymentService;
use App\Services\PurchasePlanService;
use App\Services\PurchaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Every page opens, with the data it promises, for the people allowed to see it.
 */
class WebPagesTest extends TestCase
{
    use RefreshDatabase;

    /** A small but complete day of data. */
    private function seedDay(): Customer
    {
        $today = today()->toDateString();
        $vendor = Vendor::factory()->create();
        DailyRate::factory()->for($vendor)->create(['rate' => 520]);
        $trip = Trip::factory()->create();
        $this->setSellingRates($today);

        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate($today);
        $pickup = $plans->addItem($plan, $vendor, PoultryType::Broiler, 300, 520, $trip);
        $plans->collect($pickup, 300);

        $customer = Customer::factory()->create(['opening_balance' => 2000]);
        $orders = app(OrderService::class);
        $order = $orders->create($customer, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 250, 'rate' => 560]]);
        $orders->assign([$order], $trip);
        $orders->deliver($order->fresh(), amountCollected: 40000);
        $orders->create($customer, $today, [['poultry_type' => PoultryType::Layer, 'quantity' => 20, 'rate' => 400]]);

        app(PaymentService::class)->collect($customer, 10000);
        app(PurchaseService::class)->stock($vendor, PoultryType::Breeder, 500, 400, $today);

        return $customer;
    }

    /**
     * @return array<string, array{0: string, 1: string, 2: list<string>}>
     */
    public static function pages(): array
    {
        return [
            'rates' => ['rates.index', 'rates/index', ['date', 'type', 'typeCounts', 'rates', 'pending', 'summary']],
            'vendors' => ['vendors.index', 'vendors/index', ['vendors', 'today', 'totalPayable']],
            'purchase plan' => ['purchase-plan.index', 'purchase-plan/index', ['date', 'plan.items', 'rates', 'vendors', 'trips', 'needs', 'estimatedCost']],
            'bulk purchases' => ['bulk-purchases.index', 'bulk-purchases/index', ['filters', 'purchases', 'vendors', 'vendorFilter', 'stock', 'totals.types']],
            'customers' => ['customers.index', 'customers/index', ['customers', 'customers.0.discounts.broiler.per_base', 'totalOutstanding']],
            'new customer' => ['customers.create', 'customers/form', ['sellingRates.broiler.rate']],
            'orders' => ['orders.index', 'orders/index', ['date', 'orders', 'trips', 'sellingRates.broiler.is_set', 'summary.demand', 'summary.rate_pending']],
            'new order' => ['orders.create', 'orders/form', ['date', 'today', 'customers', 'customers.0.discounts.layer.per_base', 'sellingRates.broiler.rate']],
            'assignments' => ['assignments.index', 'assignments/index', ['date', 'trips', 'unassignedOrders', 'unassignedPickups', 'drivers', 'vehicles']],
            'drivers' => ['drivers.index', 'fleet/drivers', ['drivers']],
            'vehicles' => ['vehicles.index', 'fleet/vehicles', ['vehicles']],
            'payments' => ['payments.index', 'payments/index', ['date', 'outstanding', 'collections', 'summary', 'methods']],
            'warehouse' => ['warehouse.index', 'warehouse/index', ['stock', 'unsettled', 'trips', 'movements']],
            'daily stock report' => ['warehouse.daily', 'warehouse/daily', ['from', 'to', 'type', 'report.days', 'report.totals', 'trips', 'balances']],
            'overall stock report' => ['warehouse.report', 'warehouse/report', ['from', 'to', 'report.types', 'report.reasons', 'report.corrections', 'report.vendors', 'trips', 'balances']],
            'reports' => ['reports.index', 'reports/index', ['filters', 'today', 'customers']],
            'summary report' => ['reports.summary', 'reports/summary', ['from', 'to', 'report.orders', 'report.purchases', 'report.expenses', 'report.drivers', 'report.periods']],
            'whatsapp' => ['whatsapp.index', 'whatsapp/index', ['webhook', 'connection', 'messages', 'review', 'vendors', 'customers']],
            'website messages' => ['contact-requests.index', 'contact-requests/index', ['waiting', 'done', 'unansweredMessages']],
            'users' => ['users.index', 'users/index', ['users', 'roles']],
            'webhooks' => ['webhooks.index', 'webhooks/index', ['endpoints', 'deliveries', 'events']],
            'activity' => ['activity.index', 'activity/index', ['logs']],
            'driver' => ['driver.index', 'driver/index', ['date', 'pickups', 'deliveries']],
        ];
    }

    /**
     * @param  list<string>  $props
     */
    #[DataProvider('pages')]
    public function test_the_page_opens_with_its_data(string $route, string $component, array $props): void
    {
        $this->seedDay();
        // The new order page only offers customers without an order made today.
        Customer::factory()->create();

        $this->actingAs(User::factory()->create())
            ->get(route($route))
            ->assertOk()
            ->assertInertia(function (Assert $page) use ($component, $props) {
                $page->component($component);

                foreach ($props as $prop) {
                    $page->has($prop);
                }
            });
    }

    public function test_the_customer_page_shows_history_and_balance(): void
    {
        $customer = $this->seedDay();

        $this->actingAs(User::factory()->create())
            ->get(route('customers.show', $customer))
            ->assertInertia(fn (Assert $page) => $page
                ->component('customers/show')
                ->where('customer.id', $customer->id)
                // 2,000 opening + 140,000 delivered - 40,000 at delivery - 10,000 collected
                ->where('customer.balance', 92000)
                ->where('openingOutstanding', 0)
                ->has('orders', 2)
                ->has('payments', 3)
            );
    }

    public function test_the_payments_page_lists_who_owes_what(): void
    {
        $customer = $this->seedDay();

        $this->actingAs(User::factory()->role(UserRole::Accountant)->create())
            ->get(route('payments.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('summary.outstanding', 92000)
                ->where('summary.customers_owing', 1)
                ->where('summary.collected', 50000)
                ->where('summary.collected_by_cashier', 10000)
                ->where('summary.collected_at_delivery', 40000)
                ->where('outstanding.0.customer.id', $customer->id)
                ->where('outstanding.0.deliveries.0.outstanding', 92000)
                ->has('collections', 3)
            );
    }

    public function test_the_customer_report_shows_orders_payments_and_what_is_owed(): void
    {
        $customer = $this->seedDay();
        $today = today()->toDateString();

        // No customer chosen yet: the filters, but no report.
        $this->actingAs(User::factory()->create())
            ->get(route('reports.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('report', null)
                ->where('filters.from', today()->startOfMonth()->toDateString())
                ->where('filters.to', $today)
                ->has('customers', 1));

        $this->get(route('reports.index', ['customer' => $customer->id, 'from' => $today, 'to' => $today]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.customer', $customer->id)
                ->where('report.customer.id', $customer->id)
                ->has('report.rows', 2) // the delivered broiler order and the open layer order
                ->where('report.totals.delivered_orders', 1)
                ->where('report.totals.not_delivered_orders', 1)
                ->where('report.totals.amount', 140000)
                ->where('report.totals.paid', 48000) // 40,000 at delivery + 8,000 collected later
                ->where('report.totals.paid_at_delivery', 40000)
                ->where('report.totals.owed', 92000)
                ->where('report.types.0.poultry_type', 'broiler')
                ->where('report.types.0.quantity', 250)
                ->has('report.payments', 3) // 40,000 + 2,000 opening balance + 8,000
                ->where('report.account.brought_forward', 2000)
                ->where('report.account.billed', 140000)
                ->where('report.account.received', 50000)
                ->where('report.account.closing', 92000)
                ->where('report.account.now', 92000));

        // Only layer: just the open order, nothing bought yet.
        $this->get(route('reports.index', ['customer' => $customer->id, 'from' => $today, 'to' => $today, 'type' => 'layer']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.type', 'layer')
                ->has('report.rows', 1)
                ->where('report.rows.0.items.0.poultry_type', 'layer')
                ->where('report.totals.amount', 0)
                ->where('report.totals.owed', 0));

        // Days before anything happened: only the opening balance.
        $this->get(route('reports.index', ['customer' => $customer->id, 'from' => '2020-01-01', 'to' => '2020-01-31']))
            ->assertInertia(fn (Assert $page) => $page
                ->has('report.rows', 0)
                ->where('report.account.brought_forward', 2000)
                ->where('report.account.closing', 2000));
    }

    public function test_the_customer_report_shares_payments_between_types(): void
    {
        $customer = Customer::factory()->create();
        $orders = app(OrderService::class);
        $date = today()->toDateString();

        $order = $orders->create($customer, $date, [
            ['poultry_type' => PoultryType::Breeder, 'quantity' => 10, 'rate' => 400], // 4,000
            ['poultry_type' => PoultryType::Layer, 'quantity' => 10, 'rate' => 100],   // 1,000
        ]);
        $orders->deliver($order, amountCollected: 2500); // half paid

        $this->actingAs(User::factory()->create())
            ->get(route('reports.index', ['customer' => $customer->id, 'from' => $date, 'to' => $date, 'type' => 'breeder']))
            ->assertInertia(fn (Assert $page) => $page
                ->has('report.rows.0.items', 1)
                ->where('report.totals.amount', 4000)
                ->where('report.totals.paid', 2000)
                ->where('report.totals.owed', 2000)
                ->where('report.account.billed', 5000));
    }

    public function test_the_customer_report_can_be_downloaded_for_excel(): void
    {
        $customer = $this->seedDay();
        $this->actingAs(User::factory()->create());

        $response = $this->get(route('reports.export', ['customer' => $customer->id]))->assertOk();
        $this->assertStringContainsString('text/csv', (string) $response->headers->get('Content-Type'));
        $csv = $response->streamedContent();
        $this->assertStringContainsString($customer->name, $csv);
        $this->assertStringContainsString('"Still receivable on these orders",92000', $csv);
        $this->assertStringContainsString('Money received (all types)', $csv);

        $this->get(route('reports.export'))->assertNotFound();
    }

    public function test_the_overall_summary_adds_up_everything_in_the_dates(): void
    {
        $this->seedDay();
        $today = today()->toDateString();
        $driver = Trip::query()->firstOrFail()->driver_id;

        Expense::create(['expense_date' => $today, 'name' => 'Fuel', 'amount' => 3000, 'paid_amount' => 1000]);
        Expense::create(['expense_date' => $today, 'name' => 'Salary', 'driver_id' => $driver, 'amount' => 5000, 'paid_amount' => 5000]);

        $this->actingAs(User::factory()->create())
            ->get(route('reports.summary', ['from' => $today, 'to' => $today]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('reports/summary')
                ->where('report.days', 1)
                // Orders: the delivered broiler order and the open layer order.
                ->where('report.orders.totals.orders', 2)
                ->where('report.orders.totals.delivered', 1)
                ->where('report.orders.totals.open', 1)
                ->where('report.orders.totals.amount', 140000)
                ->where('report.orders.totals.paid', 48000)
                ->where('report.orders.totals.owed', 92000)
                // Purchases: 300 kg broiler picked up (156,000) + 500 kg breeder stocked (200,000).
                ->where('report.purchases.totals.amount', 356000)
                ->where('report.purchases.totals.purchases', 2)
                ->has('report.vendors.rows', 1)
                ->where('report.collections.totals.amount', 50000)
                ->where('report.collections.totals.at_delivery', 40000)
                ->where('report.collections.totals.later', 10000)
                ->where('report.expenses.totals.amount', 3000)
                ->where('report.expenses.groups.0.name', 'Fuel')
                ->where('report.driver_payments.totals.amount', 5000)
                ->where('report.drivers.rows.0.driver_id', $driver)
                ->where('report.drivers.rows.0.trips', 1)
                ->where('report.drivers.rows.0.deliveries', 1)
                ->where('report.drivers.rows.0.collected', 40000)
                ->where('report.drivers.rows.0.paid', 5000)
                // 1,000 on the fuel + 5,000 to the driver; nothing to vendors yet.
                ->where('report.cash.out', 6000)
                ->where('report.cash.net', 44000)
                // 250 kg x (560 - 520) = 10,000, less 3,000 and 5,000.
                ->where('report.result.gross_profit', 10000)
                ->where('report.result.net_profit', 2000)
                ->where('report.periods.by', 'day')
                ->has('report.periods.rows', 1)
            );

        // A long range is broken down by month.
        $this->get(route('reports.summary', ['from' => '2026-01-01', 'to' => '2026-12-31']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('report.periods.by', 'month')
                ->has('report.periods.rows', 12));

        $csv = $this->get(route('reports.summary-export', ['from' => $today, 'to' => $today]))->assertOk()->streamedContent();
        $this->assertStringContainsString('"Net profit",2000', $csv);
        $this->assertStringContainsString('VENDOR PURCHASES', $csv);
    }

    public function test_the_cashier_sees_money_pages_but_not_operations(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());

        $this->get(route('dashboard'))->assertOk();
        $this->get(route('payments.index'))->assertOk();
        $this->get(route('customers.index'))->assertOk();
        $this->get(route('reports.index'))->assertOk();

        $this->get(route('orders.index'))->assertForbidden();
        $this->get(route('purchase-plan.index'))->assertForbidden();
        $this->get(route('warehouse.index'))->assertForbidden();
        $this->get(route('users.index'))->assertForbidden();
        $this->post(route('customers.store'), ['name' => 'X', 'phone' => '03001234567'])->assertForbidden();
    }

    public function test_the_manager_runs_operations_but_not_the_owner_pages(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Manager)->create());

        $this->get(route('orders.index'))->assertOk();
        $this->get(route('whatsapp.index'))->assertOk();
        $this->get(route('users.index'))->assertForbidden();
        $this->get(route('webhooks.index'))->assertForbidden();
        $this->get(route('activity.index'))->assertForbidden();
    }

    public function test_the_driver_page_shows_only_the_drivers_own_checked_tasks(): void
    {
        $user = User::factory()->role(UserRole::Driver)->create();
        $trip = Trip::factory()->create(['driver_id' => Driver::factory()->create(['user_id' => $user->id])->id]);
        $orders = app(OrderService::class);
        $this->setSellingRates();

        // Given to the driver: on the phone at once. One that still needs checking waits,
        // and so does another driver's.
        $mine = Order::factory()->withItem()->create();
        $toCheck = Order::factory()->withItem()->create(['status' => OrderStatus::NeedsConfirmation]);
        $orders->assign([$mine, $toCheck], $trip);
        $orders->assign([Order::factory()->withItem()->create()], Trip::factory()->create());

        $this->actingAs($user)
            ->get(route('driver.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('driver/index')
                ->where('trip.id', $trip->id)
                ->has('deliveries', 1)
                ->where('deliveries.0.id', $mine->id)
            );

        $this->get(route('orders.index'))->assertRedirect(route('driver.index'));
    }
}
