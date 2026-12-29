<?php

namespace Tests\Feature\Operations;

use App\Enums\PaymentMethod;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Expense;
use App\Models\MoneyTransfer;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\CashService;
use App\Services\MoneyService;
use App\Services\PaymentService;
use App\Services\SettlementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Cash, Easypaisa, JazzCash and bank: what is where, and moving it to the bank. */
class MoneyTest extends TestCase
{
    use RefreshDatabase;

    private User $office;

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-12 18:00');
        $this->office = User::factory()->role(UserRole::Accountant)->create();
        $this->customer = Customer::factory()->create(['name' => 'Ali Shop']);
        $this->actingAs($this->office);

        $this->receive(50000, PaymentMethod::Cash);
        $this->receive(20000, PaymentMethod::Easypaisa);
        $this->receive(8000, PaymentMethod::JazzCash);
        $this->receive(5000, PaymentMethod::Bank);
    }

    private function receive(float $amount, PaymentMethod $method, string $date = '2026-12-12'): void
    {
        app(PaymentService::class)->collect($this->customer, $amount, $date, method: $method);
    }

    /** @return array<string, float> account => balance */
    private function balances(string $date = '2026-12-12'): array
    {
        return array_column(app(MoneyService::class)->accounts($date, $date)['rows'], 'balance', 'account');
    }

    /** @param array<string, mixed> $data */
    private function move(string $from, float $amount, array $data = []): void
    {
        $this->post(route('money.store'), ['from_account' => $from, 'to_account' => 'bank', 'amount' => $amount, 'moved_on' => '2026-12-12', ...$data])
            ->assertSessionHasNoErrors();
    }

    public function test_money_received_and_paid_counts_in_its_own_account(): void
    {
        VendorPayment::query()->create(['vendor_id' => Vendor::factory()->create()->id, 'amount' => 3000, 'paid_on' => '2026-12-12', 'method' => 'easypaisa']);
        Expense::factory()->create(['expense_date' => '2026-12-12', 'amount' => 1000, 'paid_amount' => 1000]);
        Expense::factory()->create(['expense_date' => '2026-12-12', 'amount' => 500, 'paid_amount' => 500, 'method' => 'jazzcash']);

        $this->assertEquals(['cash' => 49000, 'easypaisa' => 17000, 'jazzcash' => 7500, 'bank' => 5000], $this->balances());
        // The next day starts with it.
        $this->assertEquals($this->balances(), $this->balances('2026-12-13'));
    }

    public function test_moving_money_to_the_bank_changes_both_accounts_and_not_the_total(): void
    {
        $total = app(CashService::class)->day('2026-12-12')['total'];

        $this->move('easypaisa', 15000);
        $this->move('cash', 40000, ['reference' => 'SLIP-9']);

        $this->assertEquals(['cash' => 10000, 'easypaisa' => 5000, 'jazzcash' => 8000, 'bank' => 60000], $this->balances());
        $this->assertEquals($total, app(CashService::class)->day('2026-12-12')['total']);

        $accounts = app(CashService::class)->report('2026-12-12')['accounts'];
        $this->assertEquals($total, $accounts['totals']['balance']);
        $this->assertEqualsCanonicalizing([15000.0, 40000.0], array_column($accounts['moves'], 'amount'));

        // The cash box of the day has less, by what went to the bank.
        $cash = app(SettlementService::class)->accountReport('2026-12-12')['cash'];
        $this->assertEquals(10000, $cash['net_cash']);
        $this->assertEquals(40000, $cash['moved_out']);
    }

    public function test_a_move_needs_two_different_accounts_an_amount_and_no_future_date(): void
    {
        $this->post(route('money.store'), ['from_account' => 'bank', 'to_account' => 'bank', 'amount' => 0, 'moved_on' => '2026-12-13'])
            ->assertSessionHasErrors(['to_account', 'amount', 'moved_on']);

        $this->assertSame(0, MoneyTransfer::query()->count());
    }

    public function test_a_cheque_is_in_the_bank_from_the_day_it_clears(): void
    {
        $this->receive(9000, PaymentMethod::Cheque, '2026-12-10');
        $receipt = $this->customer->payments()->where('method', 'cheque')->sole()->receipt;

        $this->assertEquals(5000, $this->balances()['bank']);
        $this->assertEquals(9000, app(MoneyService::class)->accounts('2026-12-12', '2026-12-12')['waiting']);

        $this->post(route('payments.clear', $receipt), ['cleared_on' => '2026-12-11'])->assertSessionHasNoErrors();

        $this->assertEquals(0, $this->balances('2026-12-10')['bank']);
        $this->assertEquals(9000, app(MoneyService::class)->accounts('2026-12-10', '2026-12-10')['waiting']);
        $this->assertEquals(9000, $this->balances('2026-12-11')['bank']);
        $this->assertEquals(14000, $this->balances()['bank']);
    }

    public function test_the_real_balance_can_be_typed_in(): void
    {
        $this->post(route('money.balance'), ['account' => 'cash', 'balance' => 48000, 'moved_on' => '2026-12-12'])->assertSessionHasNoErrors();
        $this->post(route('money.balance'), ['account' => 'bank', 'balance' => 105000, 'moved_on' => '2026-12-12'])->assertSessionHasNoErrors();

        $this->assertEquals(48000, $this->balances()['cash']);
        $this->assertEquals(105000, $this->balances()['bank']);
    }

    public function test_payments_from_before_easypaisa_and_jazzcash_were_separate_still_count(): void
    {
        $this->assertArrayNotHasKey('online', $this->balances());

        $this->receive(6000, PaymentMethod::Online);
        $this->assertEquals(6000, $this->balances()['online']);

        $this->move('online', 6000);
        $this->assertEquals(11000, $this->balances()['bank']);
    }

    public function test_the_page_lists_every_payment_and_move_with_filters(): void
    {
        VendorPayment::query()->create(['vendor_id' => Vendor::factory()->create(['name' => 'Bilal Farm'])->id, 'amount' => 3000, 'paid_on' => '2026-12-12', 'method' => 'bank']);
        Expense::factory()->create(['expense_date' => '2026-12-12', 'name' => 'Diesel', 'amount' => 1000, 'paid_amount' => 1000]);
        $this->move('cash', 40000);

        $count = fn (array $query, int $n) => $this->get(route('money.index', $query))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('money/index')->has('entries.data', $n)->has('accounts.rows', 4)->has('now.rows', 4));

        $count([], 7);
        $count(['kind' => 'in'], 4);
        $count(['kind' => 'out'], 2);
        $count(['kind' => 'move'], 1);
        $count(['account' => 'bank'], 3);
        $count(['q' => 'Bilal'], 1);
        $count(['from' => '2026-12-01', 'to' => '2026-12-11'], 0);
    }

    public function test_only_the_owner_removes_a_move(): void
    {
        $this->move('cash', 40000);
        $move = MoneyTransfer::query()->sole();

        $this->delete(route('money.destroy', $move))->assertForbidden();
        $this->actingAs(User::factory()->create())->delete(route('money.destroy', $move))->assertRedirect();

        $this->assertEquals(50000, $this->balances()['cash']);
    }

    public function test_an_expense_keeps_what_it_was_paid_from(): void
    {
        $this->post(route('expenses.store'), ['expense_date' => '2026-12-12', 'name' => 'Rent', 'amount' => 2000, 'status' => 'unpaid'])->assertSessionHasNoErrors();
        $expense = Expense::query()->sole();

        $this->post(route('expenses.pay', $expense), ['amount' => 1500, 'method' => 'easypaisa'])->assertSessionHasNoErrors();
        $this->post(route('expenses.pay', $expense), ['amount' => 500, 'method' => 'cash'])->assertSessionHasNoErrors();

        $this->assertSame(PaymentMethod::Easypaisa, $expense->fresh()->method);
        $this->assertEquals(18000, $this->balances()['easypaisa']);
        $this->assertEquals(50000, $this->balances()['cash']);
    }
}
