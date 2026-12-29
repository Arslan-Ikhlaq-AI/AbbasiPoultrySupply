<?php

namespace Tests\Feature\Operations;

use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\CashService;
use App\Services\PaymentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class CashTest extends TestCase
{
    use RefreshDatabase;

    private User $office;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-12 18:00');
        $this->office = User::factory()->role(UserRole::Accountant)->create();

        // Paid expenses are the simplest money to move on a day.
        foreach (['2026-12-09' => 100, '2026-12-10' => 200, '2026-12-11' => 300, '2026-12-12' => 400] as $day => $amount) {
            Expense::factory()->create(['expense_date' => $day, 'amount' => $amount, 'paid_amount' => $amount]);
        }
    }

    /** @return array{0: float, 1: float, 2: float} previous, today, total */
    private function cash(string $date): array
    {
        $c = app(CashService::class)->day($date);

        return [$c['previous'], $c['today'], $c['total']];
    }

    /** @param array<string, mixed> $data */
    private function type(string $date, array $data): void
    {
        $this->actingAs($this->office)->post(route('cash.store'), ['date' => $date, ...$data])->assertSessionHasNoErrors();
    }

    public function test_the_cash_of_a_day_is_what_was_received_less_what_was_paid_not_the_profit(): void
    {
        Expense::query()->delete();
        $vendor = Vendor::factory()->create();

        // Received 20 lakh, paid the vendors 8 lakh, expenses 1 lakh: 11 lakh.
        app(PaymentService::class)->collect(Customer::factory()->create(), 2000000, '2026-12-11');
        VendorPayment::query()->create(['vendor_id' => $vendor->id, 'amount' => 800000, 'paid_on' => '2026-12-11', 'method' => 'cash']);
        Expense::factory()->create(['expense_date' => '2026-12-11', 'amount' => 150000, 'paid_amount' => 100000]);

        // What was bought or delivered but not paid moves no cash.
        Purchase::query()->create(['vendor_id' => $vendor->id, 'purchase_date' => '2026-12-11', 'poultry_type' => 'broiler', 'quantity' => 1000, 'rate' => 1000, 'amount' => 1000000]);
        Order::factory()->create(['delivery_date' => '2026-12-11', 'status' => 'delivered', 'total_amount' => 5000000]);

        $this->type('2026-12-11', ['previous' => 500000]);

        $this->assertEquals([500000, 1100000, 1600000], $this->cash('2026-12-11'));
        $this->assertEquals([1600000, 0, 1600000], $this->cash('2026-12-12'));
    }

    public function test_the_total_of_a_day_is_the_previous_cash_of_the_next(): void
    {
        $this->assertEquals([0, -100, -100], $this->cash('2026-12-09'));
        $this->assertEquals([-100, -200, -300], $this->cash('2026-12-10'));
        $this->assertEquals([-600, -400, -1000], $this->cash('2026-12-12'));
    }

    public function test_each_amount_can_be_typed_in_and_emptied_again(): void
    {
        $this->type('2026-12-10', ['previous' => 50000, 'note' => 'Old cash']);
        $this->assertEquals([0, -100, -100], $this->cash('2026-12-09'));
        $this->assertEquals([50000, -200, 49800], $this->cash('2026-12-10'));
        $this->assertEquals([49500, -400, 49100], $this->cash('2026-12-12'));

        $this->type('2026-12-10', ['previous' => 50000, 'today' => 1000, 'total' => '']);
        $this->assertEquals([50000, 1000, 51000], $this->cash('2026-12-10'));
        $this->assertEquals([50700, -400, 50300], $this->cash('2026-12-12'));

        $this->type('2026-12-10', ['previous' => 50000, 'today' => 1000, 'total' => 60000]);
        $this->assertEquals([50000, 1000, 60000], $this->cash('2026-12-10'));
        $this->assertEquals([60000, -300, 59700], $this->cash('2026-12-11'));

        // Over several days: before + cash of the days + what was changed by hand = after.
        $range = app(CashService::class)->run('2026-12-09', '2026-12-12');
        unset($range['days']);
        $this->assertEquals(['previous' => 0, 'today' => 200, 'adjusted' => 59100, 'total' => 59300], $range);

        $this->type('2026-12-10', ['previous' => '', 'today' => '', 'total' => '']);
        $this->assertEquals([-100, -200, -300], $this->cash('2026-12-10'));
        $this->assertDatabaseEmpty('cash_entries');

        $this->post(route('cash.store'), ['date' => '2026-12-13', 'total' => 1])->assertSessionHasErrors('date');
    }

    public function test_settling_with_cash_in_hand_sets_the_total_cash(): void
    {
        $settle = fn (array $data) => $this->actingAs($this->office)
            ->post(route('settlements.settle', 'account'), ['date' => '2026-12-10', ...$data]);

        $settle(['carry' => 'cash'])->assertSessionHasErrors('carry_amount');
        $settle(['carry' => 'cash', 'carry_amount' => 20000])->assertSessionHasNoErrors();

        $this->assertEquals([-100, -200, 20000], $this->cash('2026-12-10'));
        $this->assertEquals([20000, -300, 19700], $this->cash('2026-12-11'));

        $this->get(route('settlements.accounts', ['date' => '2026-12-10']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('balance.total', 20000)
                ->where('balance.calculated.total', -300)
                ->where('settlement.carry_amount', 20000));

        // Typed in later: that one counts. Emptied: the cash in hand again.
        $this->travel(5)->minutes();
        $this->type('2026-12-11', ['previous' => 7000]);
        $this->assertEquals([7000, -300, 6700], $this->cash('2026-12-11'));
        $this->type('2026-12-11', ['previous' => '']);
        $this->assertEquals([20000, -300, 19700], $this->cash('2026-12-11'));

        // Unsettled: calculated again.
        $this->post(route('settlements.unsettle', 'account'), ['date' => '2026-12-10']);
        $this->assertEquals([-300, -300, -600], $this->cash('2026-12-11'));

        // Settled the normal way: the calculated total goes on.
        $settle(['carry' => 'total', 'carry_amount' => 5]);
        $this->assertNull(DaySettlement::sole()->carry_amount);
        $this->assertEquals([-300, -300, -600], $this->cash('2026-12-11'));
    }

    public function test_it_shows_on_today_the_summaries_and_the_excel_file(): void
    {
        $this->type('2026-12-12', ['previous' => 9000]);

        foreach (['dashboard' => 'balance', 'reports.daily' => 'balance', 'settlements.close' => 'balance', 'reports.summary' => 'report.balance'] as $route => $prop) {
            $this->get(route($route))->assertInertia(fn (Assert $page) => $page->where("{$prop}.total", 8600));
        }

        $this->assertStringContainsString('"Total cash at the end of 2026-12-12",8600', $this->get(route('reports.summary-export'))->streamedContent());
    }

    public function test_the_payments_report_counts_the_day_the_money_moved(): void
    {
        [$ali, $babar] = Customer::factory()->count(2)->sequence(['route_position' => 1], ['route_position' => 2])->create();
        $vendor = Vendor::factory()->create(['name' => 'Bilal']);
        $pay = app(PaymentService::class);

        // Delivered yesterday, paid today in two parts; and one payment of yesterday.
        Order::factory()->create(['customer_id' => $ali->id, 'delivery_date' => '2026-12-11', 'status' => 'delivered', 'total_amount' => 90000]);
        $pay->collect($ali, 70000, '2026-12-12');
        $pay->collect($ali, 30000, '2026-12-12');
        $pay->collect($babar, 20000, '2026-12-12');
        $pay->collect($babar, 5000, '2026-12-11');
        VendorPayment::query()->create(['vendor_id' => $vendor->id, 'amount' => 640000, 'paid_on' => '2026-12-12', 'method' => 'cash']);

        $this->type('2026-12-12', ['previous' => 880000]);

        $this->get(route('reports.payments'))->assertInertia(fn (Assert $page) => $page
            ->component('reports/payments')
            ->where('date', '2026-12-12')
            ->has('report.customers', 2)
            ->where('report.customers.0.amount', 100000)
            ->where('report.customers.1.amount', 20000)
            ->where('report.received', 120000)
            ->where('report.previous', 880000)
            ->where('report.total', 1000000)
            ->where('report.expenses_total', 400)
            ->where('report.after_expenses', 999600)
            ->where('report.vendors', [['id' => $vendor->id, 'name' => 'Bilal', 'amount' => 640000]])
            ->where('report.adjusted', 0)
            ->where('report.remaining', 359600));

        // A total typed in by hand shows as its own line, so the sheet still adds up.
        $this->type('2026-12-12', ['total' => 360000]);
        $this->get(route('reports.payments'))->assertInertia(fn (Assert $page) => $page
            ->where('report.adjusted', 400)
            ->where('report.remaining', 360000));

        // As a PDF: this day, and a day with nothing on it.
        foreach (['2026-12-12', '2026-12-01'] as $date) {
            $pdf = $this->get(route('reports.payments-pdf', ['date' => $date]))->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->assertStringStartsWith('%PDF', (string) $pdf->getContent());
        }
    }

    public function test_a_driver_cannot_change_it(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create())
            ->post(route('cash.store'), ['date' => '2026-12-12', 'total' => 1]);

        $this->assertDatabaseEmpty('cash_entries');
    }
}
