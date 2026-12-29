<?php

namespace App\Http\Controllers;

use App\Enums\ExpenseStatus;
use App\Enums\PaymentMethod;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\ExpenseRequest;
use App\Models\Driver;
use App\Models\Expense;
use App\Support\Activity;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/**
 * Business expenses, kept day by day: what was spent, why, and how much
 * of it is paid.
 */
class ExpenseController extends Controller
{
    use WorksWithDates;

    /** Every expense of one month, grouped by the day it belongs to. */
    public function index(Request $request): Response
    {
        $month = $this->monthFrom($request);
        $start = $month->copy()->startOfMonth();
        $end = $month->copy()->endOfMonth();

        $expenses = Expense::query()
            ->with('creator:id,name', 'driver:id,name')
            ->whereBetween('expense_date', [$start->toDateString(), $end->toDateString()])
            ->orderByDesc('expense_date')
            ->orderByDesc('id')
            ->get();

        $days = $expenses
            ->groupBy('expense_date')
            ->map(fn (Collection $items, string $date) => [
                'date' => $date,
                'count' => $items->count(),
                ...$this->totals($items),
                'expenses' => $items->map(fn (Expense $e) => $e->toPage())->values(),
            ])
            ->values();

        $today = today()->toDateString();
        $todays = Expense::query()->where('expense_date', $today)->get();
        $owed = Expense::query()->where('status', '!=', ExpenseStatus::Paid)->get();

        return Inertia::render('expenses/index', [
            'month' => $start->format('Y-m'),
            'currentMonth' => today()->format('Y-m'),
            'prevMonth' => $start->copy()->subMonth()->format('Y-m'),
            // No browsing into months that have not started yet.
            'nextMonth' => $start->copy()->addMonth()->lte(today()) ? $start->copy()->addMonth()->format('Y-m') : null,
            'today' => $today,
            'days' => $days,
            'monthTotals' => [...$this->totals($expenses), 'count' => $expenses->count()],
            'todayTotals' => [...$this->totals($todays), 'count' => $todays->count()],
            // Everything still to be paid, from any month.
            'owed' => [
                'amount' => round($owed->sum(fn (Expense $e) => $e->remaining()), 2),
                'count' => $owed->count(),
            ],
        ]);
    }

    /** The page to add an expense, for the day in ?date= (today by default). */
    public function create(Request $request): Response
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return Inertia::render('expenses/form', [
            'expense' => null,
            ...$this->formProps($date),
        ]);
    }

    /** The same page filled in. ?date= only changes the "already saved that day" list. */
    public function edit(Request $request, Expense $expense): Response
    {
        $date = min($this->dateFrom($request, default: $expense->expense_date), today()->toDateString());

        $expense->load('driver:id,name');

        return Inertia::render('expenses/form', [
            'expense' => $expense->toPage(),
            ...$this->formProps($date, $expense),
        ]);
    }

    public function store(ExpenseRequest $request): RedirectResponse
    {
        $expense = Expense::create([...$request->expense(), 'created_by' => $request->user()?->id]);

        Activity::log('expense.created', 'Added expense '.$expense->name.' of Rs '.number_format((float) $expense->amount)." for {$expense->expense_date}", $expense);
        $this->toast(__('Expense “:name” saved.', ['name' => $expense->name]));

        // "Save and add another" stays on the same day.
        if ($request->boolean('another')) {
            return to_route('expenses.create', ['date' => $expense->expense_date]);
        }

        return to_route('expenses.index', ['month' => substr($expense->expense_date, 0, 7)]);
    }

    public function update(ExpenseRequest $request, Expense $expense): RedirectResponse
    {
        $expense->update($request->expense());

        Activity::log('expense.updated', 'Changed expense '.$expense->name.' of Rs '.number_format((float) $expense->amount)." for {$expense->expense_date}", $expense);
        $this->toast(__('Expense “:name” updated.', ['name' => $expense->name]));

        return to_route('expenses.index', ['month' => substr($expense->expense_date, 0, 7)]);
    }

    /** Pay off some or all of what is still owed on an expense. */
    public function pay(Request $request, Expense $expense): RedirectResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:'.$expense->remaining()],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
        ], [
            'amount.max' => __('Only :amount is still to be paid.', ['amount' => 'Rs '.number_format($expense->remaining())]),
        ], ['amount' => __('amount')]);

        DB::transaction(function () use ($expense, $data) {
            $expense->update([
                // An expense has one method: once part of it is paid, the rest counts with it.
                'method' => (float) $expense->paid_amount > 0 ? $expense->method : ($data['method'] ?? $expense->method),
                'paid_amount' => round((float) $expense->paid_amount + (float) $data['amount'], 2),
            ]);
        });

        Activity::log('expense.paid', 'Paid Rs '.number_format((float) $data['amount'])." on expense {$expense->name}", $expense);
        $this->toast($expense->status === ExpenseStatus::Paid
            ? __('“:name” is now fully paid.', ['name' => $expense->name])
            : __('Payment on “:name” saved.', ['name' => $expense->name]));

        return back();
    }

    public function destroy(Expense $expense): RedirectResponse
    {
        $expense->delete();

        Activity::log('expense.deleted', 'Deleted expense '.$expense->name.' of Rs '.number_format((float) $expense->amount)." for {$expense->expense_date}", $expense);
        $this->toast(__('Expense “:name” deleted.', ['name' => $expense->name]));

        return back();
    }

    /**
     * What the add / edit page needs besides the expense itself.
     *
     * @return array<string, mixed>
     */
    private function formProps(string $date, ?Expense $editing = null): array
    {
        return [
            'date' => $date,
            'today' => today()->toDateString(),
            // What is already saved for the chosen day, so nothing is entered twice.
            'dayExpenses' => Expense::query()
                ->with('driver:id,name')
                ->where('expense_date', $date)
                ->when($editing, fn ($q) => $q->whereKeyNot($editing->id))
                ->orderBy('id')
                ->get()
                ->map(fn (Expense $e) => $e->toPage()),
            // For salaries and advances: the money can be marked as given to a driver.
            'drivers' => Driver::query()
                ->where(fn ($q) => $q->where('is_active', true)->when($editing?->driver_id, fn ($q, $id) => $q->orWhereKey($id)))
                ->orderBy('name')
                ->get(['id', 'name'])
                ->map(fn (Driver $d) => ['id' => $d->id, 'name' => $d->name]),
            // Names used before, offered while typing.
            'suggestions' => Expense::query()
                ->select('name')
                ->groupBy('name')
                ->orderByRaw('count(*) desc')
                ->limit(30)
                ->pluck('name'),
        ];
    }

    /**
     * @param  Collection<int, Expense>  $expenses
     * @return array{total: float, paid: float, remaining: float}
     */
    private function totals(Collection $expenses): array
    {
        return [
            'total' => round((float) $expenses->sum(fn (Expense $e) => (float) $e->amount), 2),
            'paid' => round((float) $expenses->sum(fn (Expense $e) => (float) $e->paid_amount), 2),
            'remaining' => round((float) $expenses->sum(fn (Expense $e) => $e->remaining()), 2),
        ];
    }

    /** The month in ?month=YYYY-MM, or this month. */
    private function monthFrom(Request $request): CarbonImmutable
    {
        $value = $request->query('month');

        if (is_string($value) && preg_match('/^\d{4}-\d{2}$/', $value)) {
            try {
                $month = CarbonImmutable::createFromFormat('!Y-m', $value);

                if ($month && $month->lte(today())) {
                    return $month;
                }
            } catch (Throwable) {
                // Fall through to this month.
            }
        }

        return today()->toImmutable()->startOfMonth();
    }
}
