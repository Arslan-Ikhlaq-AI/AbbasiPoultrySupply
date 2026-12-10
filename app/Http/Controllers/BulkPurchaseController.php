<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\BulkPurchaseRequest;
use App\Http\Resources\PurchaseResource;
use App\Models\Purchase;
use App\Models\Vendor;
use App\Services\PurchaseService;
use App\Services\StockService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Warehouse stocking: buy straight into the warehouse on special days,
 * with no customer delivery involved.
 */
class BulkPurchaseController extends Controller
{
    use WorksWithDates;

    /** The most rows the list shows at once; the totals always cover everything. */
    private const LIST_LIMIT = 500;

    public function index(Request $request, StockService $stock): Response
    {
        $from = $this->dateFrom($request, 'from', today()->subDays(29)->toDateString());
        $to = max($from, $this->dateFrom($request, 'to', today()->toDateString()));
        $type = PoultryType::tryFrom((string) $request->query('type'));
        $vendorId = $request->integer('vendor') ?: null;

        $filtered = Purchase::query()
            ->where('kind', PurchaseKind::Stocking)
            ->whereBetween('purchase_date', [$from, $to])
            ->when($type, fn ($q) => $q->where('poultry_type', $type))
            ->when($vendorId, fn ($q) => $q->where('vendor_id', $vendorId));

        $all = (clone $filtered)->get(['poultry_type', 'quantity', 'received_quantity', 'amount']);

        $purchases = $filtered
            ->with('vendor', 'creator')
            ->orderByDesc('purchase_date')
            ->orderByDesc('id')
            ->limit(self::LIST_LIMIT)
            ->get();

        $balances = $stock->balances();

        return Inertia::render('bulk-purchases/index', [
            'today' => today()->toDateString(),
            'filters' => ['from' => $from, 'to' => $to, 'type' => $type?->value, 'vendor' => $vendorId],
            'purchases' => PurchaseResource::collection($purchases)->resolve($request),
            'shown' => $purchases->count(),
            'vendors' => Vendor::query()->active()->orderBy('name')->get(['id', 'name', 'kind']),
            // Vendors bought from before, active or not, for the filter.
            'vendorFilter' => Vendor::query()
                ->whereIn('id', Purchase::query()->where('kind', PurchaseKind::Stocking)->select('vendor_id'))
                ->orderBy('name')
                ->get(['id', 'name']),
            'totals' => [
                'purchases' => $all->count(),
                'amount' => round((float) $all->sum('amount'), 2),
                'types' => collect(PoultryType::cases())->map(function (PoultryType $t) use ($all): array {
                    $rows = $all->where('poultry_type', $t);
                    $bought = round((float) $rows->sum('quantity'), 2);
                    $received = round((float) $rows->sum(fn (Purchase $p) => $p->received()), 2);
                    $amount = round((float) $rows->sum('amount'), 2);

                    return [
                        'poultry_type' => $t->value,
                        'purchases' => $rows->count(),
                        'bought' => $bought,
                        'received' => $received,
                        'short' => round($bought - $received, 2),
                        'amount' => $amount,
                        'average_rate' => $bought > 0 ? round($amount / $bought, 2) : null,
                    ];
                })->values(),
            ],
            'stock' => collect(PoultryType::cases())->map(fn (PoultryType $t) => [
                'poultry_type' => $t->value,
                'in_warehouse' => $balances[$t->value]['warehouse'],
            ])->values(),
        ]);
    }

    public function store(BulkPurchaseRequest $request, PurchaseService $purchases): RedirectResponse
    {
        $data = $request->validated();
        $vendor = $this->one(Vendor::class, $data['vendor_id']);
        $type = $request->poultryType();

        $purchase = $purchases->stock(
            $vendor,
            $type,
            $request->quantity(),
            $request->rate(),
            $data['purchase_date'],
            $data['note'] ?? null,
            $request->user(),
            $request->received(),
        );

        $short = $purchase->shortfall();

        $this->toast($short > 0
            ? __(':quantity of :type added to the warehouse. :short short on arrival was recorded as a loss.', [
                'quantity' => $type->format($purchase->received()),
                'type' => __($type->label()),
                'short' => $type->format($short),
            ])
            : __(':quantity of :type added to the warehouse.', ['quantity' => $type->format($request->quantity()), 'type' => __($type->label())]));

        return back(fallback: route('bulk-purchases.index'));
    }

    public function update(BulkPurchaseRequest $request, Purchase $purchase, PurchaseService $purchases): RedirectResponse
    {
        $data = $request->validated();

        $purchases->update(
            $purchase,
            $this->one(Vendor::class, $data['vendor_id']),
            $request->poultryType(),
            $request->quantity(),
            $request->rate(),
            $data['purchase_date'],
            $data['note'] ?? null,
            $request->user(),
            $request->received(),
        );

        $this->toast(__('Purchase updated and stock corrected.'));

        return back(fallback: route('bulk-purchases.index'));
    }

    public function destroy(Request $request, Purchase $purchase, PurchaseService $purchases): RedirectResponse
    {
        $purchases->remove($purchase, $request->user());

        $this->toast(__('Purchase removed and stock corrected.'));

        return back(fallback: route('bulk-purchases.index'));
    }
}
