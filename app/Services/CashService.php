<?php

namespace App\Services;

use App\Enums\SettlementKind;
use App\Models\CashEntry;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\User;
use App\Models\VendorPayment;
use App\Support\Activity;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * The cash of the business, day after day:
 *
 *   today's cash = received from customers - paid to vendors - expenses and salaries paid
 *   previous cash + today's cash = total cash
 *
 * and that total is the previous cash of the next day. It is about money that
 * moved, not profit: a payment counts on the day it was received, whatever day
 * the delivery was, and a purchase counts only when the vendor is paid.
 *
 * It is always worked out from the live figures, so a late change to an old
 * day carries through. A person can type in any of the three amounts of a day
 * instead; settling the accounts with "cash in hand" sets the total cash too.
 * When both were done, the later one counts.
 *
 * @phpstan-type SetAmount array{source: 'manual'|'cash', amount: float, note: string|null, by: string|null, at: string|null}
 * @phpstan-type Movement array{received: float, paid_vendors: float, expenses: float, salaries: float}
 * @phpstan-type CashDay array{date: string, previous: float, today: float, total: float, received: float, paid_vendors: float, expenses: float, salaries: float, calculated: array{previous: float, today: float, total: float}, set: array{previous: SetAmount|null, today: SetAmount|null, total: SetAmount|null}}
 */
class CashService
{
    /** @var list<string> the amounts of a day that can be typed in */
    public const array KINDS = ['previous', 'today', 'total'];

    private const array NO_MOVEMENT = ['received' => 0.0, 'paid_vendors' => 0.0, 'expenses' => 0.0, 'salaries' => 0.0];

    public function __construct(private readonly MoneyService $money) {}

    /**
     * @return CashDay
     */
    public function day(string $date): array
    {
        return $this->run($date, $date)['days'][$date];
    }

    /**
     * The payments report of one day, as it is written on paper:
     *
     *   received from each customer + previous cash = total cash
     *   total cash - expenses = remaining, - each vendor paid = remaining
     *
     * It is about the day the money moved: what is collected today is mostly
     * for yesterday's deliveries, and still counts today. The last amount is
     * the total of the day (see day()), so "adjusted" is what a person changed
     * by hand on top of the lines above it.
     *
     * @return array{customers: list<array{id: int, name: string, area: string|null, amount: float}>, received: float, previous: float, previous_set: SetAmount|null, previous_calculated: float, total: float, expenses: list<array{name: string, amount: float}>, expenses_total: float, after_expenses: float, vendors: list<array{id: int, name: string, amount: float}>, adjusted: float, remaining: float, accounts: array<string, mixed>}
     */
    public function report(string $date): array
    {
        $day = $this->day($date);

        $customers = Payment::query()->with('customer:id,name,area')->where('paid_on', $date)->byCustomerRoute()->orderBy('id')->get()
            ->groupBy('customer_id')
            ->map(fn ($payments) => [
                'id' => $payments[0]->customer->id,
                'name' => $payments[0]->customer->name,
                'area' => $payments[0]->customer->area,
                'amount' => round((float) $payments->sum('amount'), 2),
            ])->all();

        $vendors = VendorPayment::query()->with('vendor:id,name')->where('paid_on', $date)->orderBy('id')->get()
            ->groupBy('vendor_id')
            ->map(fn ($payments) => [
                'id' => $payments[0]->vendor->id,
                'name' => $payments[0]->vendor->name,
                'amount' => round((float) $payments->sum('amount'), 2),
            ])->all();

        $expenses = Expense::query()->where('expense_date', $date)->where('paid_amount', '>', 0)->orderBy('id')->get()
            ->map(fn (Expense $e) => ['name' => $e->name, 'amount' => (float) $e->paid_amount])
            ->all();

        $spent = round($day['expenses'] + $day['salaries'], 2);
        $total = round($day['previous'] + $day['received'], 2);
        $afterExpenses = round($total - $spent, 2);

        return [
            'customers' => array_values($customers),
            'received' => $day['received'],
            'previous' => $day['previous'],
            'previous_set' => $day['set']['previous'],
            'previous_calculated' => $day['calculated']['previous'],
            'total' => $total,
            'expenses' => array_values($expenses),
            'expenses_total' => $spent,
            'after_expenses' => $afterExpenses,
            'vendors' => array_values($vendors),
            'adjusted' => round($day['total'] - ($afterExpenses - $day['paid_vendors']), 2),
            'remaining' => $day['total'],
            // The same money by where it is: cash, Easypaisa, JazzCash, bank.
            'accounts' => $this->money->accounts($date, $date),
        ];
    }

    /**
     * Every day from $from to $to, and all of them together. "adjusted" is what
     * people changed by hand on top of the money that moved.
     *
     * @return array{days: array<string, CashDay>, previous: float, today: float, adjusted: float, total: float}
     */
    public function run(string $from, string $to): array
    {
        $set = $this->setAmounts($to);

        // Nothing before the last amount somebody typed in matters.
        $anchors = [
            ...array_filter(array_keys($set['previous']), fn (string $day) => $day <= $from),
            ...array_filter(array_keys($set['total']), fn (string $day) => $day < $from),
        ];
        $start = $anchors === [] ? null : max($anchors);
        $moved = $this->movements($start, $to);

        $before = array_filter(
            array_unique([...array_keys($moved), ...array_keys($set['today']), ...array_keys($set['total']), ...array_keys($set['previous'])]),
            fn (string $day) => $day < $from && ($start === null || $day >= $start),
        );
        sort($before);

        $carried = 0.0;

        foreach ($before as $day) {
            $carried = $this->cashDay($day, $carried, $moved[$day] ?? self::NO_MOVEMENT, $set)['total'];
        }

        $days = [];
        $today = 0.0;

        for ($day = Carbon::parse($from); $day->toDateString() <= $to; $day->addDay()) {
            $key = $day->toDateString();
            $days[$key] = $this->cashDay($key, $carried, $moved[$key] ?? self::NO_MOVEMENT, $set);
            $carried = $days[$key]['total'];
            $today += $days[$key]['today'];
        }

        $previous = $days[$from]['previous'];

        return [
            'days' => $days,
            'previous' => $previous,
            'today' => round($today, 2),
            'adjusted' => round($carried - $previous - $today, 2),
            'total' => $carried,
        ];
    }

    /**
     * Type in amounts of a day. Null goes back to the calculated amount; a kind
     * that is not given, or did not change, is left alone.
     *
     * @param  array<string, float|null>  $amounts  previous|today|total => amount
     */
    public function set(string $date, array $amounts, ?string $note, User $by): void
    {
        DB::transaction(function () use ($date, $amounts, $note, $by) {
            $current = $this->setAmounts($date);

            foreach ($amounts as $kind => $amount) {
                $was = $current[$kind][$date] ?? null;
                $row = CashEntry::query()->where('amount_date', $date)->where('kind', $kind)->first();

                if ($amount === null) {
                    $row?->delete();

                    if ($kind === 'total') {
                        DaySettlement::query()
                            ->where('kind', SettlementKind::Account)
                            ->where('settlement_date', $date)
                            ->whereNotNull('settled_at')
                            ->update(['carry_amount' => null]);
                    }

                    if ($was !== null) {
                        Activity::log('cash.cleared', "Removed the {$kind} cash typed in for {$date}", $row, ['date' => $date, 'kind' => $kind, 'amount' => $was['amount']], $by);
                    }

                    continue;
                }

                $amount = round($amount, 2);

                if ($was !== null && $was['amount'] === $amount) {
                    if ($was['source'] === 'manual') {
                        $row?->update(['note' => $note]);
                    }

                    continue;
                }

                $row = CashEntry::query()->updateOrCreate(['amount_date' => $date, 'kind' => $kind], [
                    'amount' => $amount,
                    'note' => $note,
                    'set_by' => $by->id,
                    'set_at' => now(),
                ]);

                Activity::log('cash.set', "Set the {$kind} cash for {$date} to Rs ".number_format($amount), $row, ['date' => $date, 'kind' => $kind, 'amount' => $amount], $by);
            }
        });
    }

    /**
     * @param  Movement  $moved
     * @param  array{previous: array<string, SetAmount>, today: array<string, SetAmount>, total: array<string, SetAmount>}  $set
     * @return CashDay
     */
    private function cashDay(string $day, float $carried, array $moved, array $set): array
    {
        $typed = [
            'previous' => $set['previous'][$day] ?? null,
            'today' => $set['today'][$day] ?? null,
            'total' => $set['total'][$day] ?? null,
        ];

        $net = round($moved['received'] - $moved['paid_vendors'] - $moved['expenses'] - $moved['salaries'], 2);
        $previous = $typed['previous']['amount'] ?? $carried;
        $today = $typed['today']['amount'] ?? $net;
        $total = round($previous + $today, 2);

        return [
            'date' => $day,
            'previous' => $previous,
            'today' => $today,
            'total' => $typed['total']['amount'] ?? $total,
            ...$moved,
            'calculated' => ['previous' => $carried, 'today' => $net, 'total' => $total],
            'set' => $typed,
        ];
    }

    /**
     * The money that came in and went out on each day that has any.
     *
     * @return array<string, Movement>
     */
    private function movements(?string $from, string $to): array
    {
        /** @return array<string, float> */
        $byDay = fn ($query, string $date, string $amount): array => $query
            ->selectRaw("{$date} as day, SUM({$amount}) as total")
            ->where($date, '<=', $to)
            ->when($from, fn ($q) => $q->where($date, '>=', $from))
            ->groupBy($date)
            ->toBase()->get()
            ->mapWithKeys(fn ($row) => [substr((string) $row->day, 0, 10) => round((float) $row->total, 2)])
            ->all();

        $received = $byDay(Payment::query(), 'paid_on', 'amount');
        $vendors = $byDay(VendorPayment::query(), 'paid_on', 'amount');
        // Only what was really paid. Expenses do not record when, so it counts on their own date.
        $expenses = $byDay(Expense::query()->whereNull('driver_id'), 'expense_date', 'paid_amount');
        $salaries = $byDay(Expense::query()->whereNotNull('driver_id'), 'expense_date', 'paid_amount');

        $days = [];

        foreach (array_keys($received + $vendors + $expenses + $salaries) as $day) {
            $days[$day] = [
                'received' => $received[$day] ?? 0.0,
                'paid_vendors' => $vendors[$day] ?? 0.0,
                'expenses' => $expenses[$day] ?? 0.0,
                'salaries' => $salaries[$day] ?? 0.0,
            ];
        }

        return $days;
    }

    /**
     * Every amount up to $to that a person set: kind => day => amount.
     *
     * @return array{previous: array<string, SetAmount>, today: array<string, SetAmount>, total: array<string, SetAmount>}
     */
    private function setAmounts(string $to): array
    {
        $set = ['previous' => [], 'today' => [], 'total' => []];

        $settled = DaySettlement::query()
            ->with('settler:id,name')
            ->where('kind', SettlementKind::Account)
            ->where('settlement_date', '<=', $to)
            ->whereNotNull('settled_at')
            ->whereNotNull('carry_amount')
            ->get(['id', 'settlement_date', 'carry_amount', 'note', 'settled_at', 'settled_by']);

        foreach ($settled as $s) {
            $set['total'][substr((string) $s->settlement_date, 0, 10)] = [
                'source' => 'cash',
                'amount' => (float) $s->carry_amount,
                'note' => $s->note,
                'by' => $s->settler?->name,
                'at' => $s->settled_at?->toIso8601String(),
            ];
        }

        $later = fn (?array $a, CashEntry $row): bool => $a !== null && Carbon::parse($a['at'])->gt($row->set_at);

        // Totals first: a previous cash is compared with the total of the day before.
        $rows = CashEntry::query()->with('setter:id,name')->where('amount_date', '<=', $to)->get()
            ->sortBy(fn (CashEntry $row) => $row->kind === 'total' ? 0 : 1);

        foreach ($rows as $row) {
            $day = substr((string) $row->amount_date, 0, 10);

            // Something typed in or settled afterwards took its place.
            if ($later(match ($row->kind) {
                'total' => $set['total'][$day] ?? null,
                'previous' => $set['total'][Carbon::parse($day)->subDay()->toDateString()] ?? null,
                default => null,
            }, $row)) {
                continue;
            }

            $set[$row->kind][$day] = [
                'source' => 'manual',
                'amount' => (float) $row->amount,
                'note' => $row->note,
                'by' => $row->setter?->name,
                'at' => $row->set_at->toIso8601String(),
            ];
        }

        return $set;
    }
}
