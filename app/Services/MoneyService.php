<?php

namespace App\Services;

use App\Enums\ClearanceStatus;
use App\Enums\MoneyAccount;
use App\Models\Expense;
use App\Models\MoneyTransfer;
use App\Models\Payment;
use App\Models\User;
use App\Models\VendorPayment;
use App\Support\Activity;
use Illuminate\Database\Query\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/**
 * Where the money is: in cash, in Easypaisa, in JazzCash or in the bank.
 *
 *   before + received - paid out + moved in - moved out = balance
 *
 * Received is what customers paid into the account; paid out is what vendors
 * and expenses were paid from it. Moving money (cash to the bank, Easypaisa to
 * the bank) changes two accounts and never the total, so it is not income and
 * not a cost, and CashService does not count it.
 *
 * A cheque or transfer waiting to clear is in no account yet. It is received in
 * the bank on the day it clears.
 *
 * @phpstan-type AccountRow array{account: string, label: string, before: float, received: float, paid_vendors: float, expenses: float, paid: float, moved_in: float, moved_out: float, corrected: float, balance: float}
 * @phpstan-type Entry array{kind: string, id: int, receipt: string|null, day: string, method: string|null, account: string|null, from: string|null, to: string|null, amount: float, party: string|null, reference: string|null, note: string|null, by: string|null, waiting: bool}
 * @phpstan-type Accounts array{rows: list<AccountRow>, totals: array<string, float>, moves: list<array{from: string, from_label: string, to: string, to_label: string, amount: float}>, waiting: float}
 */
class MoneyService
{
    /** The day a payment came into its account: the day it cleared, for a cheque. */
    private const string RECEIVED_ON = 'COALESCE(cleared_on, paid_on)';

    private const array COLUMNS = ['before', 'received', 'paid_vendors', 'expenses', 'paid', 'moved_in', 'moved_out', 'corrected', 'balance'];

    /**
     * Every account from $from to $to.
     *
     * @return Accounts
     */
    public function accounts(string $from, string $to): array
    {
        $received = $this->sums(Payment::query()->where('status', ClearanceStatus::Cleared)->toBase(), 'method', self::RECEIVED_ON, 'amount', $from, $to);
        $vendors = $this->sums(VendorPayment::query()->toBase(), 'method', 'paid_on', 'amount', $from, $to);
        $expenses = $this->sums(Expense::query()->toBase(), 'method', 'expense_date', 'paid_amount', $from, $to);

        $between = fn () => MoneyTransfer::query()->whereNotNull('from_account')->whereNotNull('to_account')->toBase();
        $in = $this->sums($between(), 'to_account', 'moved_on', 'amount', $from, $to);
        $out = $this->sums($between(), 'from_account', 'moved_on', 'amount', $from, $to);
        $added = $this->sums(MoneyTransfer::query()->whereNull('from_account')->toBase(), 'to_account', 'moved_on', 'amount', $from, $to);
        $taken = $this->sums(MoneyTransfer::query()->whereNull('to_account')->toBase(), 'from_account', 'moved_on', 'amount', $from, $to);

        $rows = [];

        foreach (MoneyAccount::cases() as $account) {
            $now = fn (array $sums): float => round(array_sum(array_map(fn (string $m) => $sums[$m]['during'] ?? 0.0, $account->methods())), 2);
            $before = fn (array $sums): float => array_sum(array_map(fn (string $m) => $sums[$m]['before'] ?? 0.0, $account->methods()));

            $row = [
                'account' => $account->value,
                'label' => $account->label(),
                'before' => round($before($received) - $before($vendors) - $before($expenses) + $before($in) - $before($out) + $before($added) - $before($taken), 2),
                'received' => $now($received),
                'paid_vendors' => $now($vendors),
                'expenses' => $now($expenses),
                'paid' => round($now($vendors) + $now($expenses), 2),
                'moved_in' => $now($in),
                'moved_out' => $now($out),
                'corrected' => round($now($added) - $now($taken), 2),
            ];
            $row['balance'] = round($row['before'] + $row['received'] - $row['paid'] + $row['moved_in'] - $row['moved_out'] + $row['corrected'], 2);

            // The old "JazzCash / Easypaisa" only shows while it has money or something moved.
            if ($account !== MoneyAccount::Mobile || array_filter(array_intersect_key($row, array_flip(self::COLUMNS))) !== []) {
                $rows[] = $row;
            }
        }

        $moves = $between()
            ->selectRaw('from_account, to_account, SUM(amount) as total')
            ->whereBetween('moved_on', [$from, $to])
            ->groupBy('from_account', 'to_account')
            ->get()
            ->map(fn ($m) => [
                'from' => (string) $m->from_account,
                'from_label' => MoneyAccount::from($m->from_account)->label(),
                'to' => (string) $m->to_account,
                'to_label' => MoneyAccount::from($m->to_account)->label(),
                'amount' => round((float) $m->total, 2),
            ])->all();

        return [
            'rows' => $rows,
            'totals' => array_combine(self::COLUMNS, array_map(fn (string $c) => round(array_sum(array_column($rows, $c)), 2), self::COLUMNS)),
            'moves' => array_values($moves),
            // Counted as paid by the customer, but not in the bank at the end of $to.
            'waiting' => round((float) Payment::query()
                ->where('paid_on', '<=', $to)
                ->where(fn ($q) => $q
                    ->where('status', ClearanceStatus::Pending)
                    ->orWhere('cleared_on', '>', $to))
                ->sum('amount'), 2),
        ];
    }

    /**
     * Every payment in and out and every move, newest first.
     *
     * @param  array{from: string, to: string, account: string, kind: string, q: string}  $filters
     * @return LengthAwarePaginator<int, Entry>
     */
    public function entries(array $filters, int $perPage): LengthAwarePaginator
    {
        $like = '%'.$filters['q'].'%';
        $account = MoneyAccount::tryFrom($filters['account']);
        $wants = fn (string $kind): bool => in_array($filters['kind'], ['all', $kind], true);
        $search = fn (Builder $q, array $columns) => $q->when($filters['q'] !== '', fn (Builder $q) => $q->whereAny($columns, 'like', $like));
        $parts = [];

        if ($wants('in')) {
            // One line per receipt: a payment can be split over several deliveries.
            $day = "CASE WHEN payments.status = 'pending' THEN paid_on ELSE ".self::RECEIVED_ON.' END';

            $parts[] = $search(DB::table('payments')
                ->join('customers', 'customers.id', '=', 'payments.customer_id')
                ->leftJoin('users', 'users.id', '=', 'payments.collected_by')
                ->selectRaw("'in' as kind, MIN(payments.id) as id, payments.receipt as receipt, MAX({$day}) as day, MAX(payments.created_at) as created_at, payments.method as method, NULL as from_account, NULL as to_account, SUM(payments.amount) as amount, MAX(customers.name) as party, MAX(payments.reference) as reference, MAX(payments.note) as note, MAX(users.name) as by_name, payments.status as status")
                ->where('payments.status', '!=', ClearanceStatus::Bounced->value)
                ->whereRaw("{$day} BETWEEN ? AND ?", [$filters['from'], $filters['to']])
                ->when($account, fn (Builder $q) => $q->whereIn('payments.method', $account->methods()))
                ->groupBy('payments.receipt', 'payments.method', 'payments.status'), ['customers.name', 'payments.receipt', 'payments.reference', 'payments.note']);
        }

        if ($wants('out')) {
            $parts[] = $search(DB::table('vendor_payments')
                ->join('vendors', 'vendors.id', '=', 'vendor_payments.vendor_id')
                ->leftJoin('users', 'users.id', '=', 'vendor_payments.created_by')
                ->selectRaw("'vendor' as kind, vendor_payments.id as id, NULL as receipt, paid_on as day, vendor_payments.created_at as created_at, method, NULL as from_account, NULL as to_account, amount, vendors.name as party, reference, vendor_payments.note as note, users.name as by_name, NULL as status")
                ->whereBetween('paid_on', [$filters['from'], $filters['to']])
                ->when($account, fn (Builder $q) => $q->whereIn('method', $account->methods())), ['vendors.name', 'reference', 'vendor_payments.note']);

            $parts[] = $search(DB::table('expenses')
                ->leftJoin('drivers', 'drivers.id', '=', 'expenses.driver_id')
                ->leftJoin('users', 'users.id', '=', 'expenses.created_by')
                ->selectRaw("'expense' as kind, expenses.id as id, NULL as receipt, expense_date as day, expenses.created_at as created_at, method, NULL as from_account, NULL as to_account, paid_amount as amount, expenses.name as party, NULL as reference, COALESCE(drivers.name, reason) as note, users.name as by_name, NULL as status")
                ->where('paid_amount', '>', 0)
                ->whereBetween('expense_date', [$filters['from'], $filters['to']])
                ->when($account, fn (Builder $q) => $q->whereIn('method', $account->methods())), ['expenses.name', 'reason', 'drivers.name']);
        }

        if ($wants('move')) {
            $parts[] = $search(DB::table('money_transfers')
                ->leftJoin('users', 'users.id', '=', 'money_transfers.created_by')
                ->selectRaw("'move' as kind, money_transfers.id as id, NULL as receipt, moved_on as day, money_transfers.created_at as created_at, NULL as method, from_account, to_account, amount, NULL as party, reference, note, users.name as by_name, NULL as status")
                ->whereBetween('moved_on', [$filters['from'], $filters['to']])
                ->when($account, fn (Builder $q) => $q->where(fn (Builder $q) => $q->where('from_account', $account->value)->orWhere('to_account', $account->value))), ['reference', 'note']);
        }

        $all = array_shift($parts);

        foreach ($parts as $part) {
            $all->unionAll($part);
        }

        /** @var LengthAwarePaginator<int, \stdClass> $page */
        $page = DB::query()->fromSub($all, 'entries')
            ->orderByDesc('day')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();

        return $page->through($this->entry(...));
    }

    /**
     * One line of the list, as the page uses it.
     *
     * @return Entry
     */
    private function entry(\stdClass $row): array
    {
        $from = MoneyAccount::tryFrom((string) $row->from_account);
        $to = MoneyAccount::tryFrom((string) $row->to_account);

        return [
            'kind' => $row->kind === 'move' && (! $from || ! $to) ? 'correction' : $row->kind,
            'id' => (int) $row->id,
            'receipt' => $row->receipt,
            'day' => substr((string) $row->day, 0, 10),
            'method' => $row->method,
            'account' => $row->method ? MoneyAccount::forMethod($row->method)->label() : null,
            'from' => $from?->label(),
            'to' => $to?->label(),
            'amount' => (float) $row->amount,
            'party' => $row->party,
            'reference' => $row->reference,
            'note' => $row->note,
            'by' => $row->by_name,
            'waiting' => $row->status === ClearanceStatus::Pending->value,
        ];
    }

    /** Move money between two accounts: cash put in the bank, Easypaisa sent to the bank. */
    public function move(MoneyAccount $from, MoneyAccount $to, float $amount, string $date, ?string $reference, ?string $note, User $by): MoneyTransfer
    {
        return DB::transaction(function () use ($from, $to, $amount, $date, $reference, $note, $by) {
            $transfer = MoneyTransfer::query()->create([
                'moved_on' => $date,
                'from_account' => $from,
                'to_account' => $to,
                'amount' => round($amount, 2),
                'reference' => $reference,
                'note' => $note,
                'created_by' => $by->id,
            ]);

            Activity::log('money.moved', 'Moved Rs '.number_format($amount)." from {$from->label()} to {$to->label()} on {$date}", $transfer, ['from' => $from->value, 'to' => $to->value, 'amount' => $amount, 'date' => $date], $by);

            return $transfer;
        });
    }

    /**
     * What an account really has at the end of a day. The difference with the
     * calculated balance is kept as a correction, so nothing is hidden.
     */
    public function setBalance(MoneyAccount $account, float $balance, string $date, ?string $note, User $by): ?MoneyTransfer
    {
        return DB::transaction(function () use ($account, $balance, $date, $note, $by) {
            $rows = array_column($this->accounts($date, $date)['rows'], 'balance', 'account');
            $difference = round($balance - ($rows[$account->value] ?? 0.0), 2);

            if ($difference === 0.0) {
                return null;
            }

            $row = MoneyTransfer::query()->create([
                'moved_on' => $date,
                'from_account' => $difference < 0 ? $account : null,
                'to_account' => $difference > 0 ? $account : null,
                'amount' => abs($difference),
                'note' => $note,
                'created_by' => $by->id,
            ]);

            Activity::log('money.corrected', "Set the {$account->label()} balance to Rs ".number_format($balance)." on {$date}", $row, ['account' => $account->value, 'balance' => $balance, 'difference' => $difference, 'date' => $date], $by);

            return $row;
        });
    }

    public function remove(MoneyTransfer $transfer, User $by): void
    {
        DB::transaction(function () use ($transfer, $by) {
            $from = $transfer->from_account?->label() ?? 'correction';
            $to = $transfer->to_account?->label() ?? 'correction';

            Activity::log('money.removed', 'Removed the move of Rs '.number_format((float) $transfer->amount)." from {$from} to {$to} on {$transfer->moved_on}", $transfer, ['amount' => (float) $transfer->amount, 'date' => $transfer->moved_on], $by);

            $transfer->delete();
        });
    }

    /**
     * Amounts per key, before $from and from $from to $to.
     *
     * @param  literal-string  $key
     * @param  literal-string  $day
     * @param  literal-string  $amount
     * @return array<string, array{before: float, during: float}>
     */
    private function sums(Builder $query, string $key, string $day, string $amount, string $from, string $to): array
    {
        return $query
            ->selectRaw("{$key} as account_key, SUM(CASE WHEN {$day} < ? THEN {$amount} ELSE 0 END) as total_before, SUM(CASE WHEN {$day} >= ? THEN {$amount} ELSE 0 END) as total_during", [$from, $from])
            ->whereRaw("{$day} <= ?", [$to])
            ->groupBy($key)
            ->get()
            ->mapWithKeys(fn ($row) => [(string) $row->account_key => ['before' => (float) $row->total_before, 'during' => (float) $row->total_during]])
            ->all();
    }
}
