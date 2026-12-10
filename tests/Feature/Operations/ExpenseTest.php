<?php

namespace Tests\Feature\Operations;

use App\Enums\ExpenseStatus;
use App\Enums\UserRole;
use App\Models\Expense;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ExpenseTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_and_drivers_cannot_see_expenses(): void
    {
        $this->get(route('expenses.index'))->assertRedirect(route('login'));

        $this->actingAs(User::factory()->role(UserRole::Driver)->create())
            ->get(route('expenses.index'))
            ->assertRedirect(route('driver.index'));
    }

    public function test_the_cashier_can_open_both_pages(): void
    {
        $cashier = User::factory()->role(UserRole::Accountant)->create();

        $this->actingAs($cashier)->get(route('expenses.index'))->assertOk();
        $this->actingAs($cashier)->get(route('expenses.create'))->assertOk();
    }

    public function test_expenses_are_listed_by_day_with_day_totals(): void
    {
        $this->travelTo('2026-12-09 10:00');

        Expense::factory()->create(['expense_date' => '2026-12-09', 'name' => 'Diesel', 'amount' => 3000, 'paid_amount' => 3000]);
        Expense::factory()->create(['expense_date' => '2026-12-09', 'name' => 'Labour', 'amount' => 2000, 'paid_amount' => 500]);
        Expense::factory()->create(['expense_date' => '2026-12-07', 'name' => 'Rent', 'amount' => 10000, 'paid_amount' => 0]);
        // Last month: not on this month's page, but still counted as owed.
        Expense::factory()->create(['expense_date' => '2026-11-30', 'name' => 'Repair', 'amount' => 800, 'paid_amount' => 0]);

        $this->actingAs(User::factory()->create())
            ->get(route('expenses.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('expenses/index')
                ->where('month', '2026-12')
                ->where('nextMonth', null)
                ->has('days', 2)
                ->where('days.0.date', '2026-12-09')
                ->where('days.0.count', 2)
                ->where('days.0.total', 5000)
                ->where('days.0.paid', 3500)
                ->where('days.0.remaining', 1500)
                ->where('days.1.date', '2026-12-07')
                ->where('days.1.expenses.0.status', 'unpaid')
                ->where('todayTotals.total', 5000)
                ->where('todayTotals.count', 2)
                ->where('monthTotals.total', 15000)
                ->where('owed.amount', 12300)
                ->where('owed.count', 3)
            );

        $this->actingAs(User::factory()->create())
            ->get(route('expenses.index', ['month' => '2026-11']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('month', '2026-11')
                ->where('nextMonth', '2026-12')
                ->has('days', 1)
                ->where('days.0.expenses.0.name', 'Repair')
            );
    }

    public function test_an_expense_is_saved_for_the_chosen_day(): void
    {
        $user = User::factory()->role(UserRole::Accountant)->create();

        $this->actingAs($user)
            ->post(route('expenses.store'), [
                'expense_date' => today()->subDays(2)->toDateString(),
                'name' => 'Diesel',
                'reason' => 'Shahzore to the farms',
                'amount' => 4500,
                'status' => 'paid',
            ])
            ->assertRedirect(route('expenses.index', ['month' => today()->subDays(2)->format('Y-m')]));

        $expense = Expense::sole();
        $this->assertSame(today()->subDays(2)->toDateString(), $expense->expense_date);
        $this->assertSame('Shahzore to the farms', $expense->reason);
        $this->assertSame(4500.0, (float) $expense->paid_amount);
        $this->assertSame(ExpenseStatus::Paid, $expense->status);
        $this->assertSame($user->id, $expense->created_by);
    }

    public function test_half_paid_and_unpaid_expenses_record_what_was_paid(): void
    {
        $user = User::factory()->create();
        $base = ['expense_date' => today()->toDateString(), 'amount' => 1000];

        $this->actingAs($user)->post(route('expenses.store'), [...$base, 'name' => 'Labour', 'status' => 'partial', 'paid_amount' => 400]);
        // A paid amount sent with "unpaid" is ignored.
        $this->actingAs($user)->post(route('expenses.store'), [...$base, 'name' => 'Rent', 'status' => 'unpaid', 'paid_amount' => 999]);

        $labour = Expense::where('name', 'Labour')->sole();
        $this->assertSame(ExpenseStatus::Partial, $labour->status);
        $this->assertSame(600.0, $labour->remaining());

        $rent = Expense::where('name', 'Rent')->sole();
        $this->assertSame(ExpenseStatus::Unpaid, $rent->status);
        $this->assertSame(0.0, (float) $rent->paid_amount);
    }

    public function test_half_paid_needs_an_amount_below_the_total(): void
    {
        $user = User::factory()->create();
        $base = ['expense_date' => today()->toDateString(), 'name' => 'Labour', 'amount' => 1000, 'status' => 'partial'];

        $this->actingAs($user)->post(route('expenses.store'), $base)->assertSessionHasErrors('paid_amount');
        $this->actingAs($user)->post(route('expenses.store'), [...$base, 'paid_amount' => 1000])->assertSessionHasErrors('paid_amount');
        $this->actingAs($user)->post(route('expenses.store'), [...$base, 'expense_date' => today()->addDay()->toDateString(), 'paid_amount' => 10])->assertSessionHasErrors('expense_date');

        $this->assertSame(0, Expense::count());
    }

    public function test_save_and_add_another_stays_on_the_same_day(): void
    {
        $day = today()->subDay()->toDateString();

        $this->actingAs(User::factory()->create())
            ->post(route('expenses.store'), [
                'expense_date' => $day,
                'name' => 'Tea',
                'amount' => 300,
                'status' => 'paid',
                'another' => '1',
            ])
            ->assertRedirect(route('expenses.create', ['date' => $day]));

        $this->get(route('expenses.create', ['date' => $day]))
            ->assertInertia(fn (Assert $page) => $page
                ->component('expenses/form')
                ->where('date', $day)
                ->has('dayExpenses', 1)
                ->where('dayExpenses.0.name', 'Tea')
                ->where('suggestions', ['Tea'])
            );
    }

    public function test_an_expense_can_be_edited(): void
    {
        $expense = Expense::factory()->unpaid()->create(['amount' => 2000]);

        $this->actingAs(User::factory()->create())
            ->get(route('expenses.edit', $expense))
            ->assertInertia(fn (Assert $page) => $page
                ->component('expenses/form')
                ->where('expense.id', $expense->id)
                ->has('dayExpenses', 0)
            );

        $this->put(route('expenses.update', $expense), [
            'expense_date' => $expense->expense_date,
            'name' => 'Electricity bill',
            'amount' => 2500,
            'status' => 'partial',
            'paid_amount' => 1000,
        ])->assertRedirect();

        $expense->refresh();
        $this->assertSame('Electricity bill', $expense->name);
        $this->assertSame(ExpenseStatus::Partial, $expense->status);
        $this->assertSame(1500.0, $expense->remaining());
    }

    public function test_paying_off_an_expense_moves_it_to_fully_paid(): void
    {
        $expense = Expense::factory()->create(['amount' => 1000, 'paid_amount' => 0]);
        $user = User::factory()->role(UserRole::Accountant)->create();

        $this->actingAs($user)->post(route('expenses.pay', $expense), ['amount' => 400])->assertSessionHasNoErrors();
        $this->assertSame(ExpenseStatus::Partial, $expense->refresh()->status);

        // Never more than what is left.
        $this->actingAs($user)->post(route('expenses.pay', $expense), ['amount' => 601])->assertSessionHasErrors('amount');

        $this->actingAs($user)->post(route('expenses.pay', $expense), ['amount' => 600])->assertSessionHasNoErrors();
        $expense->refresh();
        $this->assertSame(ExpenseStatus::Paid, $expense->status);
        $this->assertSame(0.0, $expense->remaining());
    }

    public function test_only_the_owner_can_delete_an_expense(): void
    {
        $expense = Expense::factory()->create();

        $this->actingAs(User::factory()->role(UserRole::Accountant)->create())
            ->delete(route('expenses.destroy', $expense))
            ->assertForbidden();
        $this->assertModelExists($expense);

        $this->actingAs(User::factory()->create())
            ->delete(route('expenses.destroy', $expense))
            ->assertRedirect();
        $this->assertModelMissing($expense);
    }
}
