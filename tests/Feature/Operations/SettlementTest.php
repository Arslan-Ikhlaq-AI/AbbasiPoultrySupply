<?php

namespace Tests\Feature\Operations;

use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\OrderService;
use App\Services\PaymentService;
use App\Services\PurchasePlanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class SettlementTest extends TestCase
{
    use RefreshDatabase;

    private User $office;

    private Trip $trip;

    private Customer $shop;

    private Customer $hotel;

    private Vendor $vendor;

    /**
     * One driver: picks up 300 kg at Rs 500 (Rs 150,000), delivers 200 kg to a
     * shop (Rs 112,000, takes Rs 100,000 cash) and 100 kg to a hotel
     * (Rs 56,000, takes Rs 10,000 by bank).
     */
    private function day(): void
    {
        $this->travelTo('2026-12-09 18:00');
        $today = '2026-12-09';
        $this->office = User::factory()->role(UserRole::Accountant)->create();
        $this->setSellingRates($today);

        $this->vendor = Vendor::factory()->create(['opening_balance' => 20000]);
        $this->trip = Trip::factory()->create(['trip_date' => $today]);
        $this->shop = Customer::factory()->create(['opening_balance' => 5000]);
        $this->hotel = Customer::factory()->create();

        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);

        $plan = $plans->forDate($today);
        $item = $plans->addItem($plan, $this->vendor, PoultryType::Broiler, 300, 500, $this->trip);
        $plans->confirm($plan);
        $plans->collect($item, 300);

        $a = $orders->create($this->shop, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 200, 'rate' => 560]]);
        $b = $orders->create($this->hotel, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 560]]);
        $orders->assign([$a, $b], $this->trip);
        $orders->deliver($a->fresh(), [], 100000, PaymentMethod::Cash);
        $orders->deliver($b->fresh(), [], 10000, PaymentMethod::Bank);

        // The office pays the vendor and the shop clears some old debt.
        VendorPayment::create(['vendor_id' => $this->vendor->id, 'amount' => 50000, 'paid_on' => $today, 'method' => 'cash']);
        app(PaymentService::class)->collect($this->shop, 3000, $today);

        Expense::factory()->create(['expense_date' => $today, 'name' => 'Diesel', 'amount' => 4000, 'paid_amount' => 4000]);
        Expense::factory()->create(['expense_date' => $today, 'name' => 'Salary', 'amount' => 25000, 'paid_amount' => 20000, 'driver_id' => $this->trip->driver_id]);
    }

    public function test_drivers_cannot_open_the_settlements(): void
    {
        $driver = User::factory()->role(UserRole::Driver)->create();

        $this->actingAs($driver)->get(route('settlements.drivers'))->assertRedirect(route('driver.index'));
        $this->actingAs($driver)->get(route('settlements.accounts'))->assertRedirect(route('driver.index'));
    }

    public function test_the_driver_settlement_shows_pickups_deliveries_and_money(): void
    {
        $this->day();

        $this->actingAs($this->office)
            ->get(route('settlements.drivers', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('settlements/drivers')
                ->where('date', '2026-12-09')
                ->where('settlement', null)
                ->has('report.drivers', 1)
                ->where('report.drivers.0.pickups.0.vendor', $this->vendor->name)
                ->where('report.drivers.0.pickups.0.amount', 150000)
                ->has('report.drivers.0.deliveries', 2)
                ->where('report.drivers.0.deliveries.0.total', 112000)
                ->where('report.drivers.0.deliveries.0.received', 100000)
                ->where('report.drivers.0.deliveries.0.outstanding', 12000)
                ->where('report.drivers.0.deliveries.1.received_cash', 0)
                ->where('report.drivers.0.stock.0.collected', 300)
                ->where('report.drivers.0.stock.0.delivered', 300)
                ->where('report.drivers.0.stock.0.left', 0)
                ->where('report.totals.vendor_amount', 150000)
                ->where('report.totals.sales', 168000)
                ->where('report.totals.received', 110000)
                ->where('report.totals.received_cash', 100000)
                ->where('report.totals.received_other', 10000)
                ->where('report.totals.outstanding', 58000)
            );
    }

    public function test_a_driver_day_can_be_settled_unsettled_and_settled_again(): void
    {
        $this->day();
        $driverId = $this->trip->driver_id;

        $this->actingAs($this->office)
            ->post(route('settlements.settle', 'driver'), [
                'date' => '2026-12-09',
                'handovers' => [$driverId => 99500],
                'note' => 'Rs 500 short',
            ])
            ->assertRedirect();

        $settlement = DaySettlement::sole();
        $this->assertTrue($settlement->isSettled());
        $this->assertEquals(99500, $settlement->handovers[(string) $driverId]);

        $this->actingAs($this->office)
            ->get(route('settlements.drivers', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('settlement.settled', true)
                ->where('settlement.note', 'Rs 500 short')
                ->where('changed', false)
                ->where('report.totals.received', 110000)
            );

        // Settling twice is refused: nothing changes.
        $this->actingAs($this->office)
            ->post(route('settlements.settle', 'driver'), ['date' => '2026-12-09', 'note' => 'again'])
            ->assertRedirect();
        $this->assertSame('Rs 500 short', DaySettlement::sole()->note);

        // A late payment changes the day: the saved copy stays, the page warns.
        app(PaymentService::class)->collect($this->hotel, 1000, '2026-12-09', order: $this->hotel->orders()->sole(), source: PaymentSource::Delivery);

        $this->actingAs($this->office)
            ->get(route('settlements.drivers', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('changed', true)
                ->where('report.totals.received', 110000)
            );

        $this->actingAs($this->office)
            ->post(route('settlements.unsettle', 'driver'), ['date' => '2026-12-09'])
            ->assertRedirect();

        $this->actingAs($this->office)
            ->get(route('settlements.drivers', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('settlement.settled', false)
                ->where('settlement.handovers.'.$driverId, 99500)
                ->where('report.totals.received', 111000)
            );

        $this->actingAs($this->office)
            ->post(route('settlements.settle', 'driver'), [
                'date' => '2026-12-09',
                'handovers' => [$driverId => 100000],
            ])
            ->assertRedirect();

        $this->assertTrue(DaySettlement::sole()->isSettled());
        $this->assertSame(1, DaySettlement::count());
    }

    public function test_a_day_without_drivers_or_in_the_future_cannot_be_settled(): void
    {
        $this->travelTo('2026-12-09 10:00');
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post(route('settlements.settle', 'driver'), ['date' => '2026-12-08'])
            ->assertRedirect();

        $this->actingAs($user)
            ->post(route('settlements.settle', 'account'), ['date' => '2026-12-10'])
            ->assertSessionHasErrors('date');

        $this->assertSame(0, DaySettlement::count());
    }

    public function test_the_account_settlement_covers_vendors_customers_drivers_expenses_and_salaries(): void
    {
        $this->day();

        $this->actingAs($this->office)
            ->get(route('settlements.accounts', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('settlements/accounts')
                // Vendor: owed 20,000, bought 150,000, paid 50,000 -> owes 120,000.
                ->where('report.vendors.rows.0.opening', 20000)
                ->where('report.vendors.rows.0.bought', 150000)
                ->where('report.vendors.rows.0.paid', 50000)
                ->where('report.vendors.rows.0.closing', 120000)
                ->where('report.vendors.owed_all', 120000)
                // Customers: billed 168,000, received 110,000 at the door + 3,000 at the office.
                ->where('report.customers.totals.billed', 168000)
                ->where('report.customers.totals.received_at_delivery', 110000)
                ->where('report.customers.totals.received_later', 3000)
                ->where('report.customers.owed_all', 60000)
                ->where('report.drivers.rows.0.received', 110000)
                ->where('report.drivers.rows.0.cash', 100000)
                ->where('report.drivers.rows.0.handed_over', null)
                ->where('report.expenses.totals.amount', 4000)
                ->has('report.expenses.rows', 1)
                ->where('report.salaries.rows.0.driver', $this->trip->driver->name)
                ->where('report.salaries.totals.paid', 20000)
                ->where('report.salaries.totals.remaining', 5000)
                // Cash: 103,000 in, 50,000 + 4,000 + 20,000 out.
                ->where('report.cash.in.cash', 103000)
                ->where('report.cash.in.other', 10000)
                ->where('report.cash.net_cash', 29000)
                ->where('report.result.margin', 168000 - 150000 - 29000)
            );

        $this->actingAs($this->office)
            ->post(route('settlements.settle', 'account'), ['date' => '2026-12-09', 'cash_counted' => 29000])
            ->assertRedirect();

        $this->actingAs($this->office)
            ->get(route('settlements.accounts', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('settlement.settled', true)
                ->where('settlement.cash_counted', 29000)
                ->where('changed', false)
            );
    }

    public function test_an_expense_can_be_marked_as_a_driver_salary(): void
    {
        $this->travelTo('2026-12-09 10:00');
        $trip = Trip::factory()->create();

        $this->actingAs(User::factory()->role(UserRole::Accountant)->create())
            ->post(route('expenses.store'), [
                'expense_date' => '2026-12-09',
                'name' => 'Salary',
                'driver_id' => $trip->driver_id,
                'amount' => 30000,
                'status' => 'paid',
            ])
            ->assertRedirect();

        $this->assertSame($trip->driver_id, Expense::sole()->driver_id);
    }
}
