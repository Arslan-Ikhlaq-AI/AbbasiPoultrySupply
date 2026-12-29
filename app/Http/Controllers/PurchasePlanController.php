<?php

namespace App\Http\Controllers;

use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Controllers\Concerns\GivesWork;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\GuaranteeRequest;
use App\Http\Requests\PlanItemRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Resources\PurchasePlanResource;
use App\Http\Resources\RateResource;
use App\Http\Resources\TripResource;
use App\Models\DailyRate;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\Vendor;
use App\Services\GuaranteeService;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use App\Services\TripService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Purchase planning: choose today's vendors, split the quantity between them,
 * and give each pickup to a driver. A pickup with a driver and a rate is on the
 * driver's phone at once: there is no separate confirm or send step.
 */
class PurchasePlanController extends Controller
{
    use GivesWork;
    use WorksWithDates;

    public function index(Request $request, PurchasePlanService $plans, OrderService $orders, StockService $stock, TripService $trips): Response
    {
        $date = $this->dateFrom($request);
        $plan = $plans->forDate($date)->load('items.vendor', 'items.trip.driver', 'items.trip.vehicle', 'items.collector');

        $active = $plan->items->where('status', '!=', PickupStatus::Cancelled);
        $demand = $orders->demand($date);
        $balances = $stock->balances();

        return Inertia::render('purchase-plan/index', [
            ...$this->dateNav($date),
            'plan' => (new PurchasePlanResource($plan))->resolve($request),
            // Vendor rates that settle on this day (given the day before), cheapest first, to pick from.
            'rates' => RateResource::collection(
                DailyRate::query()->with('vendor')->settlingOn($date)->orderBy('rate')->get(),
            )->resolve($request),
            'vendors' => Vendor::query()->active()->orderBy('name')->get(['id', 'name', 'kind']),
            // Trips that can collect on this day: made by then, and not past their delivery day.
            'trips' => TripResource::collection($trips->number(
                Trip::query()->with('driver', 'vehicle')->goingOn($date)->orderBy('trip_date')->orderBy('id')->get(),
            ))->resolve($request),
            ...$this->fleetOptions(),
            // Per type: what customers ordered, what is planned, what the warehouse has,
            // and how this plan uses the warehouse (skip it, part of it, or buy extra for it).
            'needs' => collect(PoultryType::cases())->map(function (PoultryType $type) use ($plan, $plans, $demand, $active, $balances): array {
                $ordered = (float) ($demand[$type->value] ?? 0);
                $inWarehouse = $balances[$type->value]['warehouse'];
                $option = $plan->stockOption($type);

                return [
                    'poultry_type' => $type->value,
                    'ordered' => $ordered,
                    // What we will really have: the collected amount once picked up, else the plan.
                    'planned' => round((float) $active->where('poultry_type', $type)->sum(
                        fn (PurchasePlanItem $i) => $i->status === PickupStatus::Collected ? $i->collected_quantity : $i->quantity,
                    ), 2),
                    'collected' => round((float) $active->where('poultry_type', $type)->sum('collected_quantity'), 2),
                    'in_warehouse' => $inWarehouse,
                    'stock_mode' => $option['mode'],
                    'stock_use' => $option['use'],
                    'from_stock' => $plans->fromStock($plan, $type, $ordered, $inWarehouse),
                    'for_stock' => $option['extra'],
                ];
            })->values(),
            'estimatedCost' => round($active->sum(fn (PurchasePlanItem $i) => $i->estimatedAmount()), 2),
        ]);
    }

    /** "Fill the plan for me": what is still needed, from the cheapest vendors of the day. */
    public function fill(PurchasePlan $plan, PurchasePlanService $plans, OrderService $orders, StockService $stock): RedirectResponse
    {
        $result = $plans->fill($plan, $orders->demand($plan->plan_date)->map(fn ($total) => (float) $total)->all(), $stock->balances());
        $added = count($result['added']);
        $noRate = collect($result['no_rate'])->map(fn (PoultryType $type) => __($type->label()))->implode(', ');

        if ($added > 0) {
            $this->toast($added === 1
                ? __('1 pickup added from the cheapest vendor. Check the numbers, then give it to a driver.')
                : __(':count pickups added from the cheapest vendors. Check the numbers, then give them to a driver.', ['count' => $added]));
        } elseif ($noRate !== '') {
            $this->toast(__('No vendor rate for :types yet. Enter a rate first.', ['types' => $noRate]), 'warning');
        } else {
            $this->toast(__('The plan already covers the orders. Nothing to add.'), 'info');
        }

        return to_route('purchase-plan.index', ['date' => $plan->plan_date]);
    }

    public function storeItem(PlanItemRequest $request, PurchasePlanService $plans): RedirectResponse
    {
        $data = $request->validated();
        $plan = $plans->forDate($data['plan_date']);

        $item = $plans->addItem(
            $plan,
            $this->one(Vendor::class, $data['vendor_id']),
            $request->poultryType(),
            $request->quantity(),
            $request->rate(),
            $this->maybe(Trip::class, $data['trip_id'] ?? null),
            $data['note'] ?? null,
            $request->boolean('on_guarantee'),
        );

        $this->toast(__(':name added to the plan.', ['name' => $item->vendor->name]));

        return to_route('purchase-plan.index', ['date' => $plan->plan_date]);
    }

    public function updateItem(PlanItemRequest $request, PurchasePlanItem $item, PurchasePlanService $plans): RedirectResponse
    {
        $plans->updateItem($item, $request->quantity(), $request->rate(), $request->validated('note'), $request->has('on_guarantee') ? $request->boolean('on_guarantee') : null);

        if ($request->has('trip_id')) {
            $plans->assign($item, $this->maybe(Trip::class, $request->validated('trip_id')));
        }

        $this->toast(__('Plan updated.'));

        return to_route('purchase-plan.index', ['date' => $item->plan->plan_date]);
    }

    public function destroyItem(PurchasePlanItem $item, PurchasePlanService $plans): RedirectResponse
    {
        $date = $item->plan->plan_date;
        $plans->removeItem($item);

        $this->toast(__('Removed from the plan.'));

        return to_route('purchase-plan.index', ['date' => $date]);
    }

    /** Give a pickup to a driver (trip_id) or take it back (empty). */
    public function assignItem(Request $request, PurchasePlanItem $item, PurchasePlanService $plans): RedirectResponse
    {
        $data = $request->validate(['trip_id' => ['nullable', 'integer', 'exists:trips,id']]);

        $plans->assign($item, $this->maybe(Trip::class, $data['trip_id'] ?? null));

        $this->toast(isset($data['trip_id']) ? __('Driver chosen for the pickup.') : __('Driver removed from the pickup.'));

        return back();
    }

    /**
     * Give many pickups (the chosen ones, or all without a driver) to a trip, or to
     * a driver: their trip for the day, made now when there is none.
     */
    public function assignDriver(Request $request, PurchasePlan $plan, PurchasePlanService $plans): RedirectResponse
    {
        $data = $request->validate([
            'item_ids' => ['nullable', 'array'],
            'item_ids.*' => ['integer'],
            ...$this->targetRules(),
            'driver_id' => ['required_without:trip_id', 'nullable', 'integer', 'exists:drivers,id'],
        ]);

        [$trip, $count] = DB::transaction(function () use ($data, $plan, $plans, $request): array {
            $trip = $this->targetTrip($data, $plan->plan_date, $request->user(), delivering: false);
            abort_if($trip === null, 422);

            return [$trip, $plans->assignMany($plan, $trip, isset($data['item_ids']) ? array_values(array_map('intval', $data['item_ids'])) : null)];
        });

        $this->toast(trans_choice(':count pickup given to :name.|:count pickups given to :name.', $count, [
            'count' => $count,
            'name' => $trip->driver->name,
        ]));

        return back();
    }

    public function collectItem(StockQuantityRequest $request, PurchasePlanItem $item, PurchasePlanService $plans): RedirectResponse
    {
        $plans->collect($item, $request->quantity(), $request->user(), $request->validated('note'), $request->onGuarantee());

        $this->toast(__('Collected from :name.', ['name' => $item->vendor->name]));

        return back();
    }

    /** Taken on guarantee: where it all went, and what we pay the vendor for it. */
    public function finishGuarantee(GuaranteeRequest $request, PurchasePlanItem $item, GuaranteeService $guarantee): RedirectResponse
    {
        $guarantee->finish($item, $request->died(), $request->givenBack(), $request->user(), $request->warehouse(), $request->delivered(), $request->amount());

        $this->toast(__('Guarantee finished. To pay :name: Rs :amount.', [
            'name' => $item->vendor->name,
            'amount' => number_format((float) $item->purchase()->value('amount')),
        ]));

        return back();
    }

    public function undoCollect(PurchasePlanItem $item, PurchasePlanService $plans): RedirectResponse
    {
        $plans->undoCollect($item);

        $this->toast(__('Collection undone.'));

        return back();
    }

    /** Skip the warehouse stock for a type, use part of it, or buy extra to fill it. */
    public function stock(Request $request, PurchasePlan $plan, PurchasePlanService $plans): RedirectResponse
    {
        $data = $request->validate([
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            'mode' => ['required', Rule::in(['auto', 'skip', 'custom'])],
            'use' => ['required_if:mode,custom', 'nullable', 'numeric', 'min:0', 'max:1000000'],
            'use_unit' => ['nullable', Rule::enum(Unit::class)],
            'extra' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'extra_unit' => ['nullable', Rule::enum(Unit::class)],
        ], attributes: ['use' => __('quantity from the warehouse'), 'extra' => __('extra for the warehouse')]);

        $type = PoultryType::from($data['poultry_type']);
        $inBase = function (string $key) use ($data, $type): ?float {
            if (! isset($data[$key]) || $data[$key] === '') {
                return null;
            }

            $unit = Unit::tryFrom((string) ($data[$key.'_unit'] ?? ''));

            return $type->toBase((float) $data[$key], $unit && $type->allows($unit) ? $unit : null);
        };

        $plans->setStockOption($plan, $type, $data['mode'], $inBase('use'), $inBase('extra') ?? 0, $request->user());

        $this->toast(__(':type stock plan saved.', ['type' => __($type->label())]));

        return to_route('purchase-plan.index', ['date' => $plan->plan_date]);
    }
}
