<?php

namespace App\Http\Controllers;

use App\Enums\ClearanceStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Http\Controllers\Concerns\PaginatesLists;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\PaymentRequest;
use App\Http\Resources\CustomerResource;
use App\Http\Resources\PaymentResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Services\PaymentService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Payment collection and recovery, for the cashier (Munshi):
 *   - Overview: who owes money, how old the debt is, cheques waiting to clear
 *   - Bills:    every delivery with its payment status
 *   - Received: every payment, with its status, filters and a CSV download
 *   - Receipt:  one payment, ready to print or send on WhatsApp
 */
class PaymentController extends Controller
{
    use PaginatesLists;
    use WorksWithDates;

    /** A delivery not fully paid after this many days is overdue. */
    public const int OVERDUE_DAYS = 7;

    private const int PER_PAGE = 25;

    public function index(Request $request): Response
    {
        $date = $this->dateFrom($request);
        $today = today();

        $unpaidOrders = Order::query()
            ->whereIn('status', OrderStatus::delivered())
            ->whereColumn('paid_amount', '<', 'total_amount')
            ->orderBy('delivery_date')
            ->orderBy('id')
            ->get();
        $unpaid = $unpaidOrders->groupBy('customer_id');

        // What each customer paid today, at the door or in the office, for any delivery (bounced money is not counted).
        $paidToday = Payment::query()
            ->where('paid_on', $today->toDateString())
            ->selectRaw('customer_id, SUM(amount) as total')
            ->groupBy('customer_id')
            ->toBase()
            ->pluck('total', 'customer_id')
            ->map(fn ($total) => round((float) $total, 2))
            ->filter(fn (float $total) => $total > 0);

        // Today's deliveries, the fully paid ones too.
        $todayOrders = Order::query()
            ->whereIn('status', OrderStatus::delivered())
            ->where('delivery_date', $today->toDateString())
            ->get()
            ->groupBy('customer_id');

        // Someone who paid everything today stays on the list for the day, marked as paid.
        // By route, those who have not paid today first (the sort keeps the route order).
        $customers = Customer::query()->withBalance()->byRoute()->get()
            ->filter(fn (Customer $c) => $c->balance() > 0 || $unpaid->has($c->id) || $paidToday->has($c->id))
            ->sortBy(fn (Customer $c) => $paidToday->has($c->id) ? 1 : 0);

        $collections = Payment::query()
            ->withBounced()
            ->with('customer', 'order', 'collector')
            ->where('paid_on', $date)
            ->byCustomerRoute()
            ->orderByDesc('id')
            ->get();

        $counted = $collections->where('status', '!=', ClearanceStatus::Bounced);

        $pending = Payment::query()
            ->with('customer', 'order', 'collector')
            ->where('status', ClearanceStatus::Pending)
            ->orderBy('paid_on')
            ->byCustomerRoute()
            ->orderBy('id')
            ->get();

        $outstanding = $customers
            ->map(fn (Customer $customer) => [
                'customer' => (new CustomerResource($customer))->resolve($request),
                'paid_today' => $paidToday[$customer->id] ?? 0.0,
                'older' => $this->orderTotals(($unpaid->get($customer->id) ?? collect())
                    ->filter(fn (Order $o) => $this->daysAgo($o) !== 0)),
                'today' => $this->orderTotals($todayOrders->get($customer->id) ?? collect()),
                'opening_outstanding' => (float) $customer->opening_balance > 0 ? $customer->openingOutstanding() : 0.0,
                'deliveries' => ($unpaid->get($customer->id) ?? collect())->map(fn (Order $order) => [
                    'id' => $order->id,
                    'number' => $order->number(),
                    'delivery_date' => $order->delivery_date,
                    'days_ago' => (int) Carbon::parse($order->delivery_date)->diffInDays($today),
                    'total_amount' => (float) $order->total_amount,
                    'paid_amount' => (float) $order->paid_amount,
                    'outstanding' => $order->outstanding(),
                ])->values(),
            ])
            ->values();

        return Inertia::render('payments/index', [
            ...$this->dateNav($date),
            // Customers who owe money or paid today, each with its unpaid deliveries:
            // not paid today first, then paid today, both in the order of the delivery route.
            'outstanding' => $outstanding,
            'collections' => PaymentResource::collection($collections)->resolve($request),
            // Cheques and transfers that count as paid but are not in the account yet.
            'pending' => PaymentResource::collection($pending)->resolve($request),
            'aging' => $this->aging(
                $unpaidOrders,
                round((float) $outstanding->sum('opening_outstanding'), 2),
                $outstanding->where('opening_outstanding', '>', 0)->count(),
            ),
            'summary' => [
                'outstanding' => round($customers->sum(fn (Customer $c) => max(0, $c->balance())), 2),
                'customers_owing' => $customers->filter(fn (Customer $c) => $c->balance() > 0)->count(),
                'collected' => round((float) $counted->sum('amount'), 2),
                // Money for earlier deliveries, as opposed to cash the drivers took today.
                'collected_by_cashier' => round((float) $counted->where('source', PaymentSource::Collection)->sum('amount'), 2),
                'collected_at_delivery' => round((float) $counted->where('source', PaymentSource::Delivery)->sum('amount'), 2),
                'collected_month' => round((float) Payment::query()
                    ->whereBetween('paid_on', [$today->copy()->startOfMonth()->toDateString(), $today->toDateString()])
                    ->sum('amount'), 2),
                'pending_amount' => round((float) $pending->sum('amount'), 2),
                'pending_count' => $pending->unique('receipt')->count(),
                'overdue_amount' => round($unpaidOrders
                    ->filter(fn (Order $o) => $this->daysAgo($o) > self::OVERDUE_DAYS)
                    ->sum(fn (Order $o) => $o->outstanding()), 2),
            ],
            'overdueDays' => self::OVERDUE_DAYS,
            'methods' => $this->methods(),
            // For "Receive payment" from anyone, not only those who owe.
            'customerOptions' => Inertia::optional(fn () => Customer::query()->withBalance()->active()->byRoute()->get()
                ->map(fn (Customer $c) => [
                    'id' => $c->id,
                    'name' => $c->name,
                    'phone_display' => $c->phoneDisplay(),
                    'area' => $c->area,
                    'balance' => $c->balance(),
                ])->values()),
        ]);
    }

    /**
     * Several deliveries added up.
     *
     * @param  Collection<int, Order>  $orders
     * @return array{count: int, total_amount: float, paid_amount: float, outstanding: float}
     */
    private function orderTotals(Collection $orders): array
    {
        return [
            'count' => $orders->count(),
            'total_amount' => round((float) $orders->sum(fn (Order $o) => (float) $o->total_amount), 2),
            'paid_amount' => round((float) $orders->sum(fn (Order $o) => (float) $o->paid_amount), 2),
            'outstanding' => round((float) $orders->sum(fn (Order $o) => $o->outstanding()), 2),
        ];
    }

    /** Every delivery and its payment status: paid, part paid, not paid, overdue. */
    public function bills(Request $request): Response
    {
        $filters = $this->billFilters($request);
        $today = today();
        $overdueBefore = $today->copy()->subDays(self::OVERDUE_DAYS)->toDateString();

        $base = Order::query()
            ->whereIn('status', OrderStatus::delivered())
            ->when($filters['from'], fn (Builder $q, string $from) => $q->where('delivery_date', '>=', $from))
            ->when($filters['to'], fn (Builder $q, string $to) => $q->where('delivery_date', '<=', $to))
            ->when($filters['q'] !== '', fn (Builder $q) => $this->searchOrders($q, $filters['q']));

        /** @var array<string, callable(Builder<Order>): void> $byStatus */
        $byStatus = [
            'open' => fn (Builder $q) => $q->whereColumn('paid_amount', '<', 'total_amount'),
            'overdue' => fn (Builder $q) => $q->whereColumn('paid_amount', '<', 'total_amount')->where('delivery_date', '<', $overdueBefore),
            'paid' => fn (Builder $q) => $q->whereColumn('paid_amount', '>=', 'total_amount'),
            'all' => fn (Builder $q) => null,
        ];

        $counts = collect($byStatus)->map(function (callable $scope) use ($base) {
            $query = $base->clone();
            $scope($query);

            $row = $query
                ->toBase()
                ->selectRaw('COUNT(*) as n, COALESCE(SUM(total_amount), 0) as billed, COALESCE(SUM(paid_amount), 0) as paid')
                ->first();

            return [
                'count' => (int) ($row->n ?? 0),
                'billed' => round((float) ($row->billed ?? 0), 2),
                'paid' => round((float) ($row->paid ?? 0), 2),
                'outstanding' => round((float) ($row->billed ?? 0) - (float) ($row->paid ?? 0), 2),
            ];
        });

        $oldestFirst = in_array($filters['status'], ['open', 'overdue'], true);

        $query = $base->clone();
        $byStatus[$filters['status']]($query);

        $orders = $query
            ->with('customer')
            ->withMax('payments', 'paid_on')
            ->orderBy('delivery_date', $oldestFirst ? 'asc' : 'desc')
            ->byCustomerRoute()
            ->orderBy('id', $oldestFirst ? 'asc' : 'desc')
            ->paginate(self::PER_PAGE)
            ->withQueryString();

        $balances = Customer::query()->withBalance()
            ->whereIn('id', collect($orders->items())->pluck('customer_id')->unique())
            ->get()
            ->mapWithKeys(fn (Customer $c) => [$c->id => $c->balance()]);

        return Inertia::render('payments/bills', [
            'filters' => $filters,
            'today' => $today->toDateString(),
            'counts' => $counts,
            'overdueDays' => self::OVERDUE_DAYS,
            'bills' => [
                'data' => collect($orders->items())->map(function (Order $order) use ($today, $balances) {
                    $days = (int) Carbon::parse($order->delivery_date)->diffInDays($today);
                    $outstanding = $order->outstanding();

                    return [
                        'id' => $order->id,
                        'number' => $order->number(),
                        'delivery_date' => $order->delivery_date,
                        'days_ago' => $days,
                        'total_amount' => (float) $order->total_amount,
                        'paid_amount' => (float) $order->paid_amount,
                        'outstanding' => $outstanding,
                        'payment_status' => $order->paymentStatus(),
                        'overdue' => $outstanding > 0 && $days > self::OVERDUE_DAYS,
                        'last_paid_on' => $order->payments_max_paid_on,
                        'customer' => [
                            'id' => $order->customer->id,
                            'name' => $order->customer->name,
                            'phone' => $order->customer->phone,
                            'phone_display' => $order->customer->phoneDisplay(),
                            'area' => $order->customer->area,
                            'balance' => $balances[$order->customer_id] ?? 0.0,
                        ],
                    ];
                })->values(),
                ...$this->pageMeta($orders),
            ],
            'methods' => $this->methods(),
        ]);
    }

    /** Every payment received, newest day first and by route within a day, with filters. One entry per receipt. */
    public function history(Request $request): Response
    {
        $filters = $this->historyFilters($request);

        $receipts = $this->historyQuery($filters)
            ->select('receipt')
            ->selectRaw('MAX(paid_on) as day, MAX(id) as last_id')
            // A receipt has one customer, so MAX() is simply that customer's place and name.
            ->selectRaw('MAX((SELECT COALESCE(route_position, '.Customer::OFF_ROUTE.') FROM customers WHERE customers.id = payments.customer_id)) as place')
            ->selectRaw('MAX((SELECT name FROM customers WHERE customers.id = payments.customer_id)) as customer_name')
            ->groupBy('receipt')
            ->orderByDesc('day')
            ->orderBy('place')
            ->orderBy('customer_name')
            ->orderByDesc('last_id')
            ->paginate(self::PER_PAGE)
            ->withQueryString();

        $rows = Payment::query()->withBounced()
            ->with('customer', 'order', 'collector')
            ->whereIn('receipt', $receipts->getCollection()->pluck('receipt'))
            ->orderByDesc('paid_on')
            ->byCustomerRoute()
            ->orderByDesc('id')
            ->get();

        // Totals for the dates and filters, before choosing a status.
        $byStatus = $this->historyQuery([...$filters, 'status' => 'all'])
            ->toBase()
            ->selectRaw('status, COALESCE(SUM(amount), 0) as total, COUNT(DISTINCT receipt) as receipts')
            ->groupBy('status')
            ->get()
            ->keyBy('status');

        $byMethod = $this->historyQuery([...$filters, 'status' => 'all'])
            ->where('status', '!=', ClearanceStatus::Bounced->value)
            ->toBase()
            ->selectRaw('method, COALESCE(SUM(amount), 0) as total')
            ->groupBy('method')
            ->pluck('total', 'method');

        $status = fn (ClearanceStatus $s) => [
            'amount' => round((float) ($byStatus[$s->value]->total ?? 0), 2),
            'count' => (int) ($byStatus[$s->value]->receipts ?? 0),
        ];

        return Inertia::render('payments/history', [
            'filters' => $filters,
            'today' => today()->toDateString(),
            'payments' => [
                'data' => PaymentResource::collection($rows)->resolve($request),
                ...$this->pageMeta($receipts),
            ],
            'summary' => [
                'cleared' => $status(ClearanceStatus::Cleared),
                'pending' => $status(ClearanceStatus::Pending),
                'bounced' => $status(ClearanceStatus::Bounced),
                'by_method' => collect(PaymentMethod::cases())->map(fn (PaymentMethod $m) => [
                    'value' => $m->value,
                    'label' => $m->label(),
                    'amount' => round((float) ($byMethod[$m->value] ?? 0), 2),
                ])->values(),
            ],
            'methods' => $this->methods(),
            'statuses' => collect(ClearanceStatus::cases())->map(fn (ClearanceStatus $s) => ['value' => $s->value, 'label' => $s->label()]),
        ]);
    }

    /** The "Received" list with its filters, as a CSV for Excel. */
    public function export(Request $request): StreamedResponse
    {
        $filters = $this->historyFilters($request);

        $rows = $this->historyQuery($filters)
            ->with('customer', 'order', 'collector')
            ->orderBy('paid_on')
            ->byCustomerRoute()
            ->orderBy('id')
            ->get();

        $name = sprintf('payments-%s-to-%s.csv', $filters['from'], $filters['to']);

        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');

            if ($out === false) {
                return;
            }

            fwrite($out, "\xEF\xBB\xBF"); // so Excel reads Urdu names correctly

            fputcsv($out, ['Date', 'Receipt', 'Customer', 'Phone', 'Paid for', 'Amount', 'Method', 'Reference', 'Taken by', 'Status', 'Receivable before', 'Receivable after', 'Collected by', 'Note']);

            foreach ($rows as $p) {
                fputcsv($out, [
                    $p->paid_on,
                    $p->receipt,
                    $p->customer->name,
                    $p->customer->phoneDisplay(),
                    match (true) {
                        $p->order_id !== null => 'Delivery '.($p->order?->number() ?? '#'.$p->order_id),
                        (float) $p->balance_before > 0 => 'Opening balance',
                        default => 'Advance',
                    },
                    (float) $p->amount,
                    $p->method->label(),
                    $p->reference,
                    $p->source === PaymentSource::Delivery ? 'Driver at delivery' : 'Cashier',
                    $p->status->label(),
                    (float) $p->balance_before,
                    (float) $p->balance_after,
                    $p->collector?->name,
                    $p->note,
                ]);
            }

            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** One receipt, ready to print or share. */
    public function receipt(Request $request, string $receipt): Response
    {
        $rows = Payment::query()->withBounced()
            ->with('customer', 'order', 'collector')
            ->where('receipt', $receipt)
            ->orderBy('id')
            ->get();

        abort_if($rows->isEmpty(), 404);

        $customer = Customer::query()->withBalance()->findOrFail($rows->first()->customer_id);

        return Inertia::render('payments/receipt', [
            'receipt' => $receipt,
            'payments' => PaymentResource::collection($rows)->resolve($request),
            'customer' => [
                'id' => $customer->id,
                'name' => $customer->name,
                'phone' => $customer->phone,
                'phone_display' => $customer->phoneDisplay(),
                'area' => $customer->area,
                'address' => $customer->address,
                'balance' => $customer->balance(),
            ],
            'business' => ['name' => config('app.name')],
            'today' => today()->toDateString(),
        ]);
    }

    public function store(PaymentRequest $request, PaymentService $payments): RedirectResponse
    {
        $data = $request->validated();
        $customer = $this->one(Customer::class, $data['customer_id']);
        $status = $request->clearanceStatus();

        $rows = $payments->collect(
            $customer,
            (float) $data['amount'],
            $data['paid_on'] ?? null,
            $request->paymentMethod(),
            $request->user(),
            $this->maybe(Order::class, $data['order_id'] ?? null),
            $data['note'] ?? null,
            reference: $data['reference'] ?? null,
            status: $status,
        );

        $left = $customer->fresh()?->balance() ?? 0.0;

        $message = __('Rs :amount received from :name.', ['amount' => number_format((float) $data['amount']), 'name' => $customer->name]).' '
            .($status === ClearanceStatus::Pending ? __('Waiting to clear.').' ' : '')
            .($left > 0 ? __('Still receivable: Rs :amount.', ['amount' => number_format($left)]) : __('Nothing left to pay.'));

        // The toast offers the receipt of what was just saved.
        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $message,
            'action' => ['label' => __('Print receipt'), 'url' => route('payments.receipt', $rows->first()->receipt)],
        ]);

        return back();
    }

    /** The cheque or transfer reached the account. */
    public function clear(Request $request, string $receipt, PaymentService $payments): RedirectResponse
    {
        $data = $request->validate([
            'cleared_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);

        $rows = $payments->clear($receipt, $data['cleared_on'] ?? null, $request->user());

        $this->toast(__('Payment of Rs :amount marked as received.', ['amount' => number_format((float) $rows->sum('amount'))]));

        return back();
    }

    /** The cheque or transfer did not arrive: the customer owes the money again. */
    public function bounce(Request $request, string $receipt, PaymentService $payments): RedirectResponse
    {
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        $rows = $payments->bounce($receipt, $data['reason'] ?? null, $request->user());

        $this->toast(
            __('Payment of Rs :amount marked as bounced. It is receivable from :name again.', [
                'amount' => number_format((float) $rows->where('status', ClearanceStatus::Bounced)->sum('amount')),
                'name' => $rows->first()->customer->name,
            ]),
            'warning',
        );

        return back();
    }

    /** Remove a payment entered by mistake. */
    public function destroy(Request $request, Payment $payment, PaymentService $payments): RedirectResponse
    {
        $payments->void($payment, $request->user());

        $this->toast(__('Payment removed.'));

        return back();
    }

    /**
     * How long money has been owed, in buckets.
     *
     * @param  EloquentCollection<int, Order>  $orders  deliveries not fully paid
     * @return list<array{key: string, amount: float, count: int}>
     */
    private function aging(EloquentCollection $orders, float $opening, int $openingCustomers): array
    {
        $bucket = function (string $key, int $min, ?int $max) use ($orders): array {
            $in = $orders->filter(function (Order $order) use ($min, $max) {
                $days = $this->daysAgo($order);

                return $days >= $min && ($max === null || $days <= $max);
            });

            return [
                'key' => $key,
                'amount' => round((float) $in->sum(fn (Order $o) => $o->outstanding()), 2),
                'count' => $in->count(),
            ];
        };

        return [
            $bucket('0-7', 0, self::OVERDUE_DAYS),
            $bucket('8-30', self::OVERDUE_DAYS + 1, 30),
            $bucket('31-60', 31, 60),
            $bucket('60+', 61, null),
            ['key' => 'opening', 'amount' => $opening, 'count' => $openingCustomers],
        ];
    }

    private function daysAgo(Order $order): int
    {
        return (int) Carbon::parse($order->delivery_date)->diffInDays(today());
    }

    /**
     * @return array{status: string, q: string, from: string|null, to: string|null}
     */
    private function billFilters(Request $request): array
    {
        $status = (string) $request->query('status', 'open');
        $from = $this->optionalDate($request, 'from');
        $to = $this->optionalDate($request, 'to');

        return [
            'status' => in_array($status, ['open', 'overdue', 'paid', 'all'], true) ? $status : 'open',
            'q' => Str::limit(trim((string) $request->query('q', '')), 80, ''),
            'from' => $from,
            'to' => $from !== null && $to !== null && $to < $from ? $from : $to,
        ];
    }

    /**
     * @return array{from: string, to: string, status: string, method: string, source: string, q: string}
     */
    private function historyFilters(Request $request): array
    {
        $today = today();
        $from = $this->dateFrom($request, 'from', $today->copy()->startOfMonth()->toDateString());
        $to = $this->dateFrom($request, 'to', $today->toDateString());
        $status = (string) $request->query('status', 'all');
        $method = (string) $request->query('method', 'all');
        $source = (string) $request->query('source', 'all');

        return [
            'from' => $from,
            'to' => $to < $from ? $from : $to,
            'status' => in_array($status, ClearanceStatus::values(), true) ? $status : 'all',
            'method' => in_array($method, PaymentMethod::values(), true) ? $method : 'all',
            'source' => in_array($source, ['delivery', 'collection'], true) ? $source : 'all',
            'q' => Str::limit(trim((string) $request->query('q', '')), 80, ''),
        ];
    }

    /**
     * @param  array{from: string, to: string, status: string, method: string, source: string, q: string}  $filters
     * @return Builder<Payment>
     */
    private function historyQuery(array $filters): Builder
    {
        return Payment::query()->withBounced()
            ->whereBetween('paid_on', [$filters['from'], $filters['to']])
            ->when($filters['status'] !== 'all', fn (Builder $q) => $q->where('status', $filters['status']))
            ->when($filters['method'] !== 'all', fn (Builder $q) => $q->where('method', $filters['method']))
            ->when($filters['source'] !== 'all', fn (Builder $q) => $q->where('source', $filters['source']))
            ->when($filters['q'] !== '', function (Builder $q) use ($filters) {
                $term = $filters['q'];
                $digits = preg_replace('/\D/', '', $term) ?? '';

                $q->where(function (Builder $q) use ($term, $digits) {
                    $q->where('receipt', 'like', "%{$term}%")
                        ->orWhere('reference', 'like', "%{$term}%")
                        ->orWhereHas('customer', function (Builder $c) use ($term, $digits) {
                            $c->where('name', 'like', "%{$term}%");

                            if (strlen($digits) >= 3) {
                                $c->orWhere('phone', 'like', '%'.ltrim($digits, '0').'%');
                            }
                        });
                });
            });
    }

    /**
     * Customer name, phone, area or the order number ("#1024" or "1024").
     *
     * @param  Builder<Order>  $query
     */
    private function searchOrders(Builder $query, string $term): void
    {
        $digits = preg_replace('/\D/', '', $term) ?? '';

        $query->where(function (Builder $q) use ($term, $digits) {
            $q->whereHas('customer', function (Builder $c) use ($term, $digits) {
                $c->where('name', 'like', "%{$term}%")->orWhere('area', 'like', "%{$term}%");

                if (strlen($digits) >= 3) {
                    $c->orWhere('phone', 'like', '%'.ltrim($digits, '0').'%');
                }
            });

            if ($digits !== '' && preg_match('/^#?\d+$/', $term)) {
                $q->orWhere('id', (int) $digits);
            }
        });
    }

    private function optionalDate(Request $request, string $key): ?string
    {
        $value = $request->query($key);

        return is_string($value) && $value !== '' ? $this->dateFrom($request, $key) : null;
    }

    /** @return Collection<int, array{value: string, label: string}> */
    private function methods(): Collection
    {
        return collect(PaymentMethod::cases())->map(fn (PaymentMethod $m) => ['value' => $m->value, 'label' => $m->label()]);
    }
}
