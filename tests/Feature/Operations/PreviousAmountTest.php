<?php

namespace Tests\Feature\Operations;

use App\Enums\UserRole;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\User;
use App\Services\DaySummaryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PreviousAmountTest extends TestCase
{
    use RefreshDatabase;

    private User $office;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-12 18:00');
        $this->office = User::factory()->role(UserRole::Accountant)->create();

        // Expenses are the simplest profit (a loss) to give a day.
        foreach (['2026-12-09' => 100, '2026-12-10' => 200, '2026-12-11' => 300, '2026-12-12' => 400] as $day => $amount) {
            Expense::factory()->create(['expense_date' => $day, 'amount' => $amount]);
        }
    }

    /** @return array{0: float, 1: float, 2: float} previous, profit, total */
    private function balance(string $date): array
    {
        $b = app(DaySummaryService::class)->balance($date);

        return [$b['previous'], $b['profit'], $b['total']];
    }

    public function test_the_total_of_a_day_is_the_previous_amount_of_the_next(): void
    {
        $this->assertEquals([0, -100, -100], $this->balance('2026-12-09'));
        $this->assertEquals([-100, -200, -300], $this->balance('2026-12-10'));
        $this->assertEquals([-600, -400, -1000], $this->balance('2026-12-12'));
    }

    public function test_the_previous_amount_can_be_typed_in_changed_and_removed(): void
    {
        $this->actingAs($this->office)
            ->post(route('previous-amount.store'), ['date' => '2026-12-10', 'amount' => 50000, 'note' => 'Old cash'])
            ->assertSessionHasNoErrors();

        $this->assertEquals([0, -100, -100], $this->balance('2026-12-09'));
        $this->assertEquals([50000, -200, 49800], $this->balance('2026-12-10'));
        $this->assertEquals([49500, -400, 49100], $this->balance('2026-12-12'));

        $this->post(route('previous-amount.store'), ['date' => '2026-12-10', 'amount' => 1000]);
        $this->assertEquals([1000, -200, 800], $this->balance('2026-12-10'));

        // Over several days: before + profit + what was changed by hand = after.
        $this->assertEquals(
            ['previous' => 0, 'profit' => -1000, 'adjusted' => 1100, 'total' => 100],
            app(DaySummaryService::class)->days('2026-12-09', '2026-12-12')['balance'],
        );

        $this->post(route('previous-amount.clear'), ['date' => '2026-12-10']);
        $this->assertEquals([-100, -200, -300], $this->balance('2026-12-10'));

        $this->post(route('previous-amount.store'), ['date' => '2026-12-13', 'amount' => 1])->assertSessionHasErrors('date');
    }

    public function test_settling_with_cash_in_hand_starts_the_next_day_with_it(): void
    {
        $settle = fn (array $data) => $this->actingAs($this->office)
            ->post(route('settlements.settle', 'account'), ['date' => '2026-12-10', ...$data]);

        $settle(['carry' => 'cash'])->assertSessionHasErrors('carry_amount');
        $settle(['carry' => 'cash', 'carry_amount' => 20000])->assertSessionHasNoErrors();

        $this->assertEquals([-100, -200, -300], $this->balance('2026-12-10'));
        $this->assertEquals([20000, -300, 19700], $this->balance('2026-12-11'));

        $this->get(route('settlements.accounts', ['date' => '2026-12-10']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('balance.total', -300)
                ->where('balance.next.amount', 20000)
                ->where('settlement.carry_amount', 20000));

        // Typed in later: that one counts. Removed: the cash in hand again.
        $this->travel(5)->minutes();
        $this->post(route('previous-amount.store'), ['date' => '2026-12-11', 'amount' => 7000]);
        $this->assertEquals([7000, -300, 6700], $this->balance('2026-12-11'));
        $this->post(route('previous-amount.clear'), ['date' => '2026-12-11']);
        $this->assertEquals([20000, -300, 19700], $this->balance('2026-12-11'));

        // Unsettled: carried over from the day before again.
        $this->post(route('settlements.unsettle', 'account'), ['date' => '2026-12-10']);
        $this->assertEquals([-300, -300, -600], $this->balance('2026-12-11'));

        // Settled the normal way: previous amount + profit goes on.
        $settle(['carry' => 'total', 'carry_amount' => 5]);
        $this->assertNull(DaySettlement::sole()->carry_amount);
        $this->assertEquals([-300, -300, -600], $this->balance('2026-12-11'));
    }

    public function test_it_shows_on_today_the_summaries_and_the_excel_file(): void
    {
        $this->actingAs($this->office)->post(route('previous-amount.store'), ['date' => '2026-12-12', 'amount' => 9000]);

        foreach (['dashboard' => 'balance', 'reports.daily' => 'balance', 'settlements.close' => 'balance', 'reports.summary' => 'report.balance'] as $route => $prop) {
            $this->get(route($route))->assertInertia(fn (Assert $page) => $page->where("{$prop}.total", 8600));
        }

        $this->assertStringContainsString('"Total amount at the end of 2026-12-12",8600', $this->get(route('reports.summary-export'))->streamedContent());
    }

    public function test_a_driver_cannot_change_it(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create())
            ->post(route('previous-amount.store'), ['date' => '2026-12-12', 'amount' => 1]);

        $this->assertDatabaseEmpty('previous_amounts');
    }
}
