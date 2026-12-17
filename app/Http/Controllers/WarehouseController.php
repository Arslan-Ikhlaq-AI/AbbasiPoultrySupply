<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\Unit;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Resources\StockMovementResource;
use App\Http\Resources\TripResource;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Services\StockService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Warehouse and unsold stock: what is in the shed, what is still out with
 * drivers, returns, losses and manual corrections.
 */
class WarehouseController extends Controller
{
    public function index(Request $request, StockService $stock): Response
    {
        $today = today()->toDateString();
        $balances = $stock->balances();

        $todayTotals = StockMovement::query()
            ->selectRaw('poultry_type as kind, type, SUM(quantity) as quantity')
            ->where('movement_date', $today)
            ->groupBy('poultry_type', 'type')
            ->toBase()
            ->get();

        $sum = fn (PoultryType $type, StockMovementType ...$kinds) => round((float) $todayTotals
            ->where('kind', $type->value)
            ->whereIn('type', array_map(fn (StockMovementType $k) => $k->value, $kinds))
            ->sum('quantity'), 2);

        $unsettled = $stock->unsettledTripStock();
        $trips = Trip::query()->with('driver', 'vehicle')->findMany($unsettled->pluck('trip_id')->unique())->keyBy('id');
        $nextDrivers = $trips->map(fn (Trip $trip) => $trip->nextShift()?->load('driver')->driver->name)->filter();

        return Inertia::render('warehouse/index', [
            'today' => $today,
            'stock' => collect(PoultryType::cases())->map(function (PoultryType $type) use ($balances, $stock, $sum): array {
                $cost = $stock->unitCost($type);

                return [
                    'poultry_type' => $type->value,
                    'warehouse' => $balances[$type->value]['warehouse'],
                    'vehicle' => $balances[$type->value]['vehicle'],
                    'unit_cost' => $cost,
                    'value' => round(max(0, $balances[$type->value]['warehouse']) * ($cost ?? 0), 2),
                    'today' => [
                        'received' => $sum($type, StockMovementType::Collected, StockMovementType::Stocked),
                        'delivered' => $sum($type, StockMovementType::Delivered),
                        'returned' => $sum($type, StockMovementType::Returned),
                        'lost' => $sum($type, StockMovementType::Loss),
                    ],
                ];
            })->values(),
            // Stock that went out with a driver and is not accounted for yet.
            'unsettled' => $unsettled
                ->filter(fn (array $row) => $trips->has($row['trip_id']))
                ->map(fn (array $row) => [
                    'trip' => (new TripResource($trips[$row['trip_id']]))->resolve($request),
                    'poultry_type' => $row['poultry_type'],
                    'quantity' => $row['quantity'],
                    // The vehicle went on with another driver: the stock may have stayed on it.
                    'next_driver' => $nextDrivers[$row['trip_id']] ?? null,
                ])
                ->values(),
            'trips' => TripResource::collection(
                Trip::query()->with('driver', 'vehicle')->goingOn($today)->orderBy('trip_date')->orderBy('id')->get(),
            )->resolve($request),
            'movements' => StockMovementResource::collection(
                StockMovement::query()->with('trip.driver', 'trip.vehicle', 'creator')->orderByDesc('id')->limit(100)->get(),
            )->resolve($request),
        ]);
    }

    /** Unsold stock brought back to the warehouse. */
    public function storeReturn(StockQuantityRequest $request, StockService $stock): RedirectResponse
    {
        $type = $request->poultryType();
        $trip = $this->maybe(Trip::class, $request->validated('trip_id'));

        $stock->returnToWarehouse($type, $request->quantity(), $trip, $request->user(), $request->validated('note'));

        $this->toast(__(':quantity of :type returned to the warehouse.', ['quantity' => $type->format($request->quantity()), 'type' => __($type->label())]));

        return $this->backToStock();
    }

    /** Dead birds, weight loss, missing stock (warehouse, or a driver's vehicle). */
    public function storeLoss(StockQuantityRequest $request, StockService $stock): RedirectResponse
    {
        $extra = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
            // Found later? It can be put on the day it happened (within the last month).
            'movement_date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today', 'after_or_equal:'.today()->subDays(31)->toDateString()],
        ]);

        $type = $request->poultryType();
        $trip = $this->maybe(Trip::class, $request->validated('trip_id'));

        $stock->loss($type, $request->quantity(), (string) $request->validated('reason'), $trip, $request->user(), $extra['movement_date'] ?? null);

        $this->toast(__('Loss of :quantity recorded.', ['quantity' => $type->format($request->quantity())]), 'warning');

        return $this->backToStock();
    }

    /** "I counted the warehouse": set the balance to the counted quantity. */
    public function storeAdjustment(Request $request, StockService $stock): RedirectResponse
    {
        $data = $request->validate([
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'counted' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'unit' => ['nullable', Rule::in(array_column(PoultryType::tryFrom((string) $request->input('poultry_type'))?->units() ?? [], 'value'))],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $type = PoultryType::from($data['poultry_type']);
        $counted = $type->toBase((float) $data['counted'], Unit::tryFrom((string) ($data['unit'] ?? '')));
        $movement = $stock->adjustTo($type, $counted, $data['reason'], $request->user());

        $this->toast($movement
            ? __(':type stock corrected to :quantity.', ['type' => __($type->label()), 'quantity' => $type->format($counted)])
            : __('The count already matches. Nothing changed.'), $movement ? 'success' : 'info');

        return $this->backToStock();
    }

    /** Clear what a driver still shows on the vehicle: returned, lost, or left on it for the next driver. */
    public function settle(Request $request, Trip $trip, StockService $stock): RedirectResponse
    {
        $data = $request->validate([
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'action' => ['required', Rule::in(['return', 'loss', 'handover'])],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $stock->settleTrip($trip, PoultryType::from($data['poultry_type']), $data['action'], $request->user(), $data['note'] ?? null);

        $this->toast(__('Stock updated.'));

        return to_route('warehouse.index');
    }

    /** Back to the page the change was made on: the warehouse, or one of the stock reports. */
    private function backToStock(): RedirectResponse
    {
        return back(fallback: route('warehouse.index'));
    }
}
