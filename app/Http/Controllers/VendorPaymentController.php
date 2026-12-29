<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Enums\PickupStatus;
use App\Http\Resources\PickupResource;
use App\Models\PurchasePlanItem;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\PurchaseService;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/**
 * Money going out: what we owe each vendor and broker, paying them, and
 * every payment made, with filters.
 */
class VendorPaymentController extends Controller
{
    private const int PER_PAGE = 25;

    public function index(Request $request): Response
    {
        $today = today();
        $filters = $this->filters($request);

        $vendors = Vendor::query()
            ->withBalance()
            ->withMax('payments', 'paid_on')
            ->withMax('purchases', 'purchase_date')
            ->orderBy('name')
            ->get()
            ->filter(fn (Vendor $v) => $v->is_active || abs($v->balance()) > 0.009);

        $history = VendorPayment::query()
            ->with('vendor:id,name,kind', 'creator:id,name')
            ->whereBetween('paid_on', [$filters['from'], $filters['to']])
            ->when($filters['vendor'], fn (Builder $q, int $id) => $q->where('vendor_id', $id))
            ->when($filters['method'] !== 'all', fn (Builder $q) => $q->where('method', $filters['method']))
            ->when($filters['q'] !== '', fn (Builder $q) => $q->where(fn (Builder $q) => $q
                ->where('reference', 'like', "%{$filters['q']}%")
                ->orWhere('note', 'like', "%{$filters['q']}%")
                ->orWhereHas('vendor', fn (Builder $v) => $v->where('name', 'like', "%{$filters['q']}%"))))
            ->orderByDesc('paid_on')
            ->orderByDesc('id');

        $paidInRange = (clone $history)->toBase()->selectRaw('method, COALESCE(SUM(amount), 0) as total, COUNT(*) as n')->groupBy('method')->get()->keyBy('method');
        $page = $history->paginate(self::PER_PAGE)->withQueryString();

        return Inertia::render('payments/vendors', [
            'filters' => $filters,
            'today' => $today->toDateString(),
            // Biggest amount we owe first.
            'vendors' => $vendors
                ->sortByDesc(fn (Vendor $v) => $v->balance())
                ->map(fn (Vendor $v) => [
                    'id' => $v->id,
                    'name' => $v->name,
                    'kind' => $v->kind,
                    'phone' => $v->phone,
                    'phone_display' => $v->phoneDisplay(),
                    'location' => $v->location,
                    'is_active' => $v->is_active,
                    'balance' => $v->balance(),
                    'last_paid_on' => $v->payments_max_paid_on,
                    'last_bought_on' => $v->purchases_max_purchase_date,
                    'days_since_paid' => $v->payments_max_paid_on
                        ? (int) Carbon::parse($v->payments_max_paid_on)->diffInDays($today)
                        : null,
                ])
                ->values(),
            'payments' => [
                'data' => $page->getCollection()->map(fn (VendorPayment $p) => [
                    'id' => $p->id,
                    'amount' => (float) $p->amount,
                    'paid_on' => $p->paid_on,
                    'method' => $p->method->value,
                    'method_label' => $p->method->label(),
                    'reference' => $p->reference,
                    'note' => $p->note,
                    'vendor' => $p->vendor ? ['id' => $p->vendor->id, 'name' => $p->vendor->name, 'kind' => $p->vendor->kind] : null,
                    'created_by' => $p->creator?->only(['id', 'name']),
                    'created_at' => $p->created_at?->toIso8601String(),
                ])->values(),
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
            'summary' => [
                'payable' => round($vendors->sum(fn (Vendor $v) => max(0, $v->balance())), 2),
                'vendors_owed' => $vendors->filter(fn (Vendor $v) => $v->balance() > 0)->count(),
                'advance' => round($vendors->sum(fn (Vendor $v) => max(0, -$v->balance())), 2),
                'paid' => round((float) $paidInRange->sum('total'), 2),
                'paid_count' => (int) $paidInRange->sum('n'),
                'paid_today' => round((float) VendorPayment::query()->where('paid_on', $today->toDateString())->sum('amount'), 2),
                'by_method' => collect(PaymentMethod::cases())->map(fn (PaymentMethod $m) => [
                    'value' => $m->value,
                    'label' => $m->label(),
                    'amount' => round((float) ($paidInRange[$m->value]->total ?? 0), 2),
                ])->values(),
            ],
            // Taken on guarantee and not finished: what we owe for these is not in the balances yet.
            'guarantees' => PickupResource::collection(PurchasePlanItem::query()
                ->with('vendor', 'plan', 'trip.driver', 'trip.vehicle')
                ->where('on_guarantee', true)
                ->where('status', PickupStatus::Collected)
                ->whereNull('guarantee_finished_at')
                ->oldest('collected_at')
                ->get())->resolve($request),
            // Finished between the chosen dates: what was picked, where it went, and what it costs.
            'claims' => PickupResource::collection(PurchasePlanItem::query()
                ->with('vendor', 'plan', 'trip.driver', 'trip.vehicle')
                ->where('on_guarantee', true)
                ->where('status', PickupStatus::Collected)
                ->whereDate('guarantee_finished_at', '>=', $filters['from'])
                ->whereDate('guarantee_finished_at', '<=', $filters['to'])
                ->when($filters['vendor'], fn (Builder $q, int $id) => $q->where('vendor_id', $id))
                ->latest('guarantee_finished_at')
                ->latest('id')
                ->limit(100)
                ->get())->resolve($request),
            'vendorOptions' => Vendor::query()->orderBy('name')->get(['id', 'name'])->map(fn (Vendor $v) => ['value' => (string) $v->id, 'label' => $v->name]),
            'methods' => collect(PaymentMethod::cases())->map(fn (PaymentMethod $m) => ['value' => $m->value, 'label' => $m->label()]),
        ]);
    }

    /** Record money paid to a vendor, and stay on the page it was paid from. */
    public function store(Request $request, Vendor $vendor, PurchaseService $purchases): RedirectResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'paid_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'reference' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $purchases->payVendor(
            $vendor,
            (float) $data['amount'],
            $data['paid_on'] ?? today()->toDateString(),
            PaymentMethod::tryFrom((string) ($data['method'] ?? '')) ?? PaymentMethod::Cash,
            $data['note'] ?? null,
            $request->user(),
            $data['reference'] ?? null,
        );

        $left = $vendor->fresh()?->balance() ?? 0.0;

        $this->toast(
            __('Rs :amount paid to :name.', ['amount' => number_format((float) $data['amount']), 'name' => $vendor->name]).' '
            .($left > 0 ? __('Still payable: Rs :amount.', ['amount' => number_format($left)]) : __('Nothing left to pay.')),
        );

        return back();
    }

    /** Remove a vendor payment entered by mistake (owner only). */
    public function destroy(Request $request, VendorPayment $payment): RedirectResponse
    {
        $vendor = $payment->vendor;

        Activity::log(
            'vendor.payment_removed',
            'Removed a payment of Rs '.number_format((float) $payment->amount)." to {$vendor->name}",
            $vendor,
            ['amount' => (float) $payment->amount, 'paid_on' => $payment->paid_on],
            $request->user(),
        );

        $payment->delete();

        $this->toast(__('Payment removed. This money is payable to :name again.', ['name' => $vendor->name]));

        return back();
    }

    /**
     * @return array{from: string, to: string, vendor: int|null, method: string, q: string}
     */
    private function filters(Request $request): array
    {
        $today = today();
        $from = $this->date($request->query('from')) ?? $today->copy()->startOfMonth()->toDateString();
        $to = $this->date($request->query('to')) ?? $today->toDateString();
        $method = (string) $request->query('method', 'all');
        $vendor = $request->query('vendor');

        return [
            'from' => $from,
            'to' => $to < $from ? $from : $to,
            'vendor' => is_string($vendor) && ctype_digit($vendor) ? (int) $vendor : null,
            'method' => in_array($method, PaymentMethod::values(), true) ? $method : 'all',
            'q' => Str::limit(trim((string) $request->query('q', '')), 80, ''),
        ];
    }

    private function date(mixed $value): ?string
    {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return null;
        }

        try {
            return Carbon::createFromFormat('Y-m-d', $value)->toDateString();
        } catch (Throwable) {
            return null;
        }
    }
}
