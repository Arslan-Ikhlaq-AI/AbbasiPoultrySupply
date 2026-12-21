<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\SettlementKind;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\Order;
use App\Models\PreviousAmount;
use App\Models\Purchase;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Support\Carbon;

/**
 * The running amount of the business, day after day:
 *
 *   previous amount + net profit of the day = total amount
 *
 * and that total is the previous amount of the next day. It is always worked
 * out from the live figures, so a late change to an old day carries through.
 *
 * A person can break the chain at the start of any day, in two ways: by typing
 * the previous amount in, or by settling the accounts of the day before with
 * the cash in hand. When both were done for one day, the later one counts.
 *
 * @phpstan-type SetAmount array{source: 'manual'|'cash', amount: float, note: string|null, by: string|null, at: string|null}
 * @phpstan-type RunningDay array{previous: float, total: float, set: SetAmount|null}
 */
class PreviousAmountService
{
    /**
     * Run the amount through the days, given the net profit of each of them.
     *
     * @param  array<string, float>  $profits  every day from first to last => net profit
     * @return array{days: array<string, RunningDay>, previous: float, profit: float, adjusted: float, total: float}
     */
    public function run(array $profits): array
    {
        if ($profits === []) {
            return ['days' => [], 'previous' => 0.0, 'profit' => 0.0, 'adjusted' => 0.0, 'total' => 0.0];
        }

        $from = (string) array_key_first($profits);
        $set = $this->setAmounts((string) array_key_last($profits));

        // Start at the last day somebody set, or from nothing at the very beginning.
        $start = array_key_last(array_filter($set, fn (string $day) => $day <= $from, ARRAY_FILTER_USE_KEY));
        $previous = round(($start === null ? 0.0 : $set[$start]['amount']) + $this->profitBefore($from, $start), 2);

        $result = ['days' => [], 'previous' => $previous, 'profit' => round(array_sum($profits), 2), 'adjusted' => 0.0, 'total' => $previous];

        foreach ($profits as $day => $profit) {
            if ($day !== $from && isset($set[$day])) {
                // Not a profit or a loss: a person changed the amount between two days.
                $result['adjusted'] = round($result['adjusted'] + $set[$day]['amount'] - $result['total'], 2);
                $result['total'] = $set[$day]['amount'];
            }

            $previous = $result['total'];
            $result['total'] = round($previous + $profit, 2);
            $result['days'][$day] = ['previous' => $previous, 'total' => $result['total'], 'set' => $set[$day] ?? null];
        }

        return $result;
    }

    /**
     * The amount a person set for the start of this day, if any.
     *
     * @return SetAmount|null
     */
    public function setFor(string $date): ?array
    {
        return $this->setAmounts($date)[$date] ?? null;
    }

    /** Type in the previous amount for the start of a day. */
    public function set(string $date, float $amount, ?string $note, User $by): PreviousAmount
    {
        $row = PreviousAmount::query()->updateOrCreate(['amount_date' => $date], [
            'amount' => round($amount, 2),
            'note' => $note,
            'set_by' => $by->id,
            'set_at' => now(),
        ]);

        Activity::log('previous_amount.set', "Set the previous amount for {$date} to Rs ".number_format($amount), $row, ['date' => $date, 'amount' => $amount], $by);

        return $row;
    }

    /** Forget the typed amount: the day carries on from the day before again. */
    public function clear(string $date, User $by): void
    {
        $row = PreviousAmount::query()->where('amount_date', $date)->first();

        if ($row === null) {
            return;
        }

        $row->delete();

        Activity::log('previous_amount.cleared', "Removed the previous amount typed in for {$date}", $row, ['date' => $date, 'amount' => (float) $row->amount], $by);
    }

    /**
     * Every day up to $to whose previous amount was set by a person, oldest first.
     *
     * @return array<string, SetAmount>
     */
    private function setAmounts(string $to): array
    {
        $set = [];

        // Cash in hand at settling is what the next day starts with.
        $settled = DaySettlement::query()
            ->with('settler:id,name')
            ->where('kind', SettlementKind::Account)
            ->where('settlement_date', '<', $to)
            ->whereNotNull('settled_at')
            ->whereNotNull('carry_amount')
            ->get(['id', 'settlement_date', 'carry_amount', 'note', 'settled_at', 'settled_by']);

        foreach ($settled as $s) {
            $set[Carbon::parse($s->settlement_date)->addDay()->toDateString()] = [
                'source' => 'cash',
                'amount' => (float) $s->carry_amount,
                'note' => $s->note,
                'by' => $s->settler?->name,
                'at' => $s->settled_at?->toIso8601String(),
            ];
        }

        foreach (PreviousAmount::query()->with('setter:id,name')->where('amount_date', '<=', $to)->get() as $row) {
            $day = substr((string) $row->amount_date, 0, 10);

            // The day before was settled with cash after this was typed in.
            if (isset($set[$day]) && Carbon::parse($set[$day]['at'])->gt($row->set_at)) {
                continue;
            }

            $set[$day] = [
                'source' => 'manual',
                'amount' => (float) $row->amount,
                'note' => $row->note,
                'by' => $row->setter?->name,
                'at' => $row->set_at->toIso8601String(),
            ];
        }

        ksort($set);

        return $set;
    }

    /**
     * Net profit of all the days before $date, from $start on (or from the first
     * record), counted as in DaySummaryService::days(): what was delivered, less
     * everything bought, the expenses and the driver salaries.
     */
    private function profitBefore(string $date, ?string $start): float
    {
        $days = fn ($query, string $column) => $query
            ->where($column, '<', $date)
            ->when($start, fn ($q) => $q->where($column, '>=', $start));

        return (float) $days(Order::query()->whereIn('status', OrderStatus::delivered()), 'delivery_date')->sum('total_amount')
            - (float) $days(Purchase::query(), 'purchase_date')->sum('amount')
            - (float) $days(Expense::query(), 'expense_date')->sum('amount');
    }
}
