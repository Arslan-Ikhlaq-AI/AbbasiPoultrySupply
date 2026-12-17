<?php

namespace App\Http\Controllers\Api;

use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Enums\Unit;
use App\Http\Controllers\Controller;
use App\Http\Requests\BulkPurchaseRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Resources\PurchaseResource;
use App\Http\Resources\StockMovementResource;
use App\Models\Purchase;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\Vendor;
use App\Services\PurchaseService;
use App\Services\StockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;

/**
 * Warehouse stock, returns, losses, corrections and bulk (stocking) purchases.
 */
class StockController extends Controller
{
    public function __construct(private readonly StockService $stock) {}

    /** GET /stock  Balance per poultry type: in the warehouse and out with drivers. */
    public function index(): JsonResponse
    {
        $balances = $this->stock->balances();

        return response()->json(['data' => collect(PoultryType::cases())->map(function (PoultryType $type) use ($balances): array {
            $cost = $this->stock->unitCost($type);

            return [
                'poultry_type' => $type->value,
                'unit' => $type->baseUnit()->value,
                'warehouse' => $balances[$type->value]['warehouse'],
                'vehicle' => $balances[$type->value]['vehicle'],
                'unit_cost' => $cost,
                'value' => round(max(0, $balances[$type->value]['warehouse']) * ($cost ?? 0), 2),
            ];
        })]);
    }

    /** GET /stock/movements?type=&from=&to= */
    public function movements(Request $request): AnonymousResourceCollection
    {
        $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d']]);

        return StockMovementResource::collection(
            StockMovement::query()
                ->with('trip.driver', 'trip.vehicle', 'creator')
                ->when(PoultryType::tryFrom((string) $request->query('type')), fn ($q, $type) => $q->where('poultry_type', $type))
                ->when($request->query('from'), fn ($q, $from) => $q->where('movement_date', '>=', $from))
                ->when($request->query('to'), fn ($q, $to) => $q->where('movement_date', '<=', $to))
                ->orderByDesc('id')
                ->paginate(min(200, max(1, $request->integer('per_page', 50)))),
        );
    }

    public function storeReturn(StockQuantityRequest $request): JsonResponse
    {
        $trip = $this->maybe(Trip::class, $request->validated('trip_id'));

        return $this->created($this->stock->returnToWarehouse(
            $request->poultryType(), $request->quantity(), $trip, $request->user(), $request->validated('note'),
        ));
    }

    public function storeLoss(StockQuantityRequest $request): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:500']]);
        $trip = $this->maybe(Trip::class, $request->validated('trip_id'));

        return $this->created($this->stock->loss(
            $request->poultryType(), $request->quantity(), (string) $request->validated('reason'), $trip, $request->user(),
        ));
    }

    /** POST /stock/adjustments  {poultry_type, counted, unit?, reason}  Set the warehouse balance to a counted quantity. */
    public function storeAdjustment(Request $request): JsonResponse
    {
        $data = $request->validate([
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'counted' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'unit' => ['nullable', Rule::in(array_column(PoultryType::tryFrom((string) $request->input('poultry_type'))?->units() ?? [], 'value'))],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $type = PoultryType::from($data['poultry_type']);
        $movement = $this->stock->adjustTo($type, $type->toBase((float) $data['counted'], Unit::tryFrom((string) ($data['unit'] ?? ''))), $data['reason'], $request->user());

        return $movement ? $this->created($movement) : response()->json(['message' => 'The count already matches.']);
    }

    /** GET /bulk-purchases  Warehouse stocking purchases. */
    public function purchases(): AnonymousResourceCollection
    {
        return PurchaseResource::collection(
            Purchase::query()->with('vendor', 'creator')->where('kind', PurchaseKind::Stocking)
                ->orderByDesc('purchase_date')->orderByDesc('id')->paginate(50),
        );
    }

    public function storePurchase(BulkPurchaseRequest $request, PurchaseService $purchases): JsonResponse
    {
        $data = $request->validated();

        $purchase = $purchases->stock(
            $this->one(Vendor::class, $data['vendor_id']),
            $request->poultryType(),
            $request->quantity(),
            $request->rate(),
            $data['purchase_date'],
            $data['note'] ?? null,
            $request->user(),
        );

        return (new PurchaseResource($purchase->load('vendor')))->response()->setStatusCode(201);
    }

    public function destroyPurchase(Request $request, Purchase $purchase, PurchaseService $purchases): JsonResponse
    {
        $purchases->remove($purchase, $request->user());

        return response()->json(null, 204);
    }

    private function created(StockMovement $movement): JsonResponse
    {
        return (new StockMovementResource($movement->load('trip.driver', 'trip.vehicle')))->response()->setStatusCode(201);
    }
}
