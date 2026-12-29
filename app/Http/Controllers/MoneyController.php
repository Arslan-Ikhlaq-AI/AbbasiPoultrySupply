<?php

namespace App\Http\Controllers;

use App\Enums\MoneyAccount;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Models\MoneyTransfer;
use App\Services\MoneyService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * "Cash & bank": what is in cash, Easypaisa, JazzCash and the bank, every
 * payment in and out, and moving money to the bank.
 */
class MoneyController extends Controller
{
    use WorksWithDates;

    private const int PER_PAGE = 30;

    private const array KINDS = ['all', 'in', 'out', 'move'];

    public function index(Request $request, MoneyService $money): Response
    {
        $today = today()->toDateString();
        $from = min($this->dateFrom($request, 'from'), $today);
        $account = (string) $request->query('account', 'all');
        $kind = (string) $request->query('kind', 'all');

        $filters = [
            'from' => $from,
            'to' => min(max($from, $this->dateFrom($request, 'to')), $today),
            'account' => in_array($account, MoneyAccount::values(), true) ? $account : 'all',
            'kind' => in_array($kind, self::KINDS, true) ? $kind : 'all',
            'q' => Str::limit(trim((string) $request->query('q', '')), 80, ''),
        ];

        $page = $money->entries($filters, self::PER_PAGE);

        return Inertia::render('money/index', [
            'filters' => $filters,
            'today' => $today,
            'accounts' => $money->accounts($filters['from'], $filters['to']),
            // What each account has now, whatever dates are chosen.
            'now' => $money->accounts($today, $today),
            'entries' => [
                'data' => $page->items(),
                'meta' => [
                    'current_page' => $page->currentPage(),
                    'last_page' => $page->lastPage(),
                    'per_page' => $page->perPage(),
                    'total' => $page->total(),
                    'from' => $page->firstItem(),
                    'to' => $page->lastItem(),
                ],
                'links' => ['prev' => $page->previousPageUrl(), 'next' => $page->nextPageUrl()],
            ],
        ]);
    }

    /** Money moved to the bank (or between any two accounts). */
    public function store(Request $request, MoneyService $money): RedirectResponse
    {
        $data = $request->validate([
            'from_account' => ['required', Rule::enum(MoneyAccount::class)],
            'to_account' => ['required', Rule::enum(MoneyAccount::class), 'different:from_account'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'moved_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'reference' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
        ], ['to_account.different' => __('Choose two different accounts.')], [
            'amount' => __('amount'),
            'moved_on' => __('date'),
        ]);

        $from = MoneyAccount::from($data['from_account']);
        $to = MoneyAccount::from($data['to_account']);

        $money->move($from, $to, (float) $data['amount'], $data['moved_on'], $data['reference'] ?? null, $data['note'] ?? null, $request->user());

        $this->toast(__('Rs :amount moved from :from to :to.', [
            'amount' => number_format((float) $data['amount']),
            'from' => __($from->label()),
            'to' => __($to->label()),
        ]));

        return back();
    }

    /** Type in what an account really has. */
    public function balance(Request $request, MoneyService $money): RedirectResponse
    {
        $data = $request->validate([
            'account' => ['required', Rule::enum(MoneyAccount::class)],
            'balance' => ['required', 'numeric', 'min:-999999999', 'max:999999999'],
            'moved_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:500'],
        ], [], ['balance' => __('balance'), 'moved_on' => __('date')]);

        $money->setBalance(MoneyAccount::from($data['account']), (float) $data['balance'], $data['moved_on'], $data['note'] ?? null, $request->user());

        $this->toast(__('Balance saved.'));

        return back();
    }

    /** Remove a move or correction entered by mistake (owner only). */
    public function destroy(Request $request, MoneyTransfer $transfer, MoneyService $money): RedirectResponse
    {
        $money->remove($transfer, $request->user());

        $this->toast(__('Removed. The balances are as before.'));

        return back();
    }
}
