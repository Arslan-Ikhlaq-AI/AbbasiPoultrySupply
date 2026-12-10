<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\PlanItemRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Resources\PickupResource;
use App\Http\Resources\PurchasePlanResource;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\Vendor;
use App\Services\PurchasePlanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The plan for a day is addressed by its date: /purchase-plans/2026-12-03
 */
class PurchasePlanController extends Controller
{
    public function __construct(private readonly PurchasePlanService $plans) {}

    public function show(string $date): PurchasePlanResource
    {
        return $this->resource($this->plans->forDate($date));
    }

    public function storeItem(PlanItemRequest $request, string $date): JsonResponse
    {
        $data = $request->validated();

        $item = $this->plans->addItem(
            $this->plans->forDate($date),
            $this->one(Vendor::class, $data['vendor_id']),
            $request->poultryType(),
            $request->quantity(),
            $request->rate(),
            $this->maybe(Trip::class, $data['trip_id'] ?? null),
            $data['note'] ?? null,
        );

        return $this->pickup($item)->response()->setStatusCode(201);
    }

    public function updateItem(PlanItemRequest $request, PurchasePlanItem $item): PickupResource
    {
        $this->plans->updateItem($item, $request->quantity(), $request->rate(), $request->validated('note'));

        if ($request->has('trip_id')) {
            $this->plans->assign($item, $this->maybe(Trip::class, $request->validated('trip_id')));
        }

        return $this->pickup($item);
    }

    public function destroyItem(PurchasePlanItem $item): JsonResponse
    {
        $this->plans->removeItem($item);

        return response()->json(null, 204);
    }

    /** POST /purchase-plan-items/{item}/assign  {trip_id: 5|null} */
    public function assignItem(Request $request, PurchasePlanItem $item): PickupResource
    {
        $data = $request->validate(['trip_id' => ['nullable', 'integer', 'exists:trips,id']]);

        return $this->pickup($this->plans->assign($item, $this->maybe(Trip::class, $data['trip_id'] ?? null)));
    }

    public function collectItem(StockQuantityRequest $request, PurchasePlanItem $item): PickupResource
    {
        return $this->pickup($this->plans->collect($item, $request->quantity(), $request->user(), $request->validated('note')));
    }

    public function undoCollect(PurchasePlanItem $item): PickupResource
    {
        return $this->pickup($this->plans->undoCollect($item));
    }

    public function confirm(Request $request, string $date): PurchasePlanResource
    {
        return $this->resource($this->plans->confirm($this->plans->forDate($date), $request->user()));
    }

    public function reopen(string $date): PurchasePlanResource
    {
        return $this->resource($this->plans->reopen($this->plans->forDate($date)));
    }

    /** Push the confirmed plan to the drivers' mobile app. */
    public function send(Request $request, string $date): PurchasePlanResource
    {
        return $this->resource($this->plans->send($this->plans->forDate($date), $request->user()));
    }

    private function resource(PurchasePlan $plan): PurchasePlanResource
    {
        return new PurchasePlanResource($plan->load('items.vendor', 'items.trip.driver', 'items.trip.vehicle'));
    }

    private function pickup(PurchasePlanItem $item): PickupResource
    {
        return new PickupResource($item->load('vendor', 'trip.driver', 'trip.vehicle'));
    }
}
