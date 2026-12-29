<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\StockMovementType;
use App\Exceptions\BusinessRuleException;
use App\Models\OrderItem;
use App\Models\Purchase;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as BaseCollection;
use Illuminate\Support\Facades\DB;

/**
 * Poultry taken "on guarantee": weak or ill birds the vendor lets us sell, and
 * we pay only for what was delivered or kept. Birds that died or went back are
 * the vendor's loss.
 *
 *   collected              on the vehicle like any pickup; the vendor is owed nothing yet
 *   guarantee finished     someone says how much was delivered, kept in our warehouse,
 *                          died, and went back to the vendor. We owe for the first two,
 *                          or the amount the office agreed with the vendor
 *
 * It can be finished at any time, by the driver or the office, before or after
 * the trip ended. So each bird is taken off from where it is now, and never twice:
 * the vehicle, else the warehouse it was unloaded in, else nothing (it was
 * written off already, or died at the customer).
 */
class GuaranteeService
{
    public function __construct(private readonly StockService $stock) {}

    /**
     * Finish the guarantee, or correct what was entered before. Quantities in kg / pieces.
     *
     * @param  float  $warehouse  not sold, kept in our warehouse
     * @param  float|null  $delivered  null = all that is left of what was collected
     * @param  float|false|null  $amount  agreed with the vendor; null = quantity x rate, false = leave it as it is
     */
    public function finish(PurchasePlanItem $item, float $died, float $givenBack, ?User $by = null, float $warehouse = 0, ?float $delivered = null, float|false|null $amount = false): PurchasePlanItem
    {
        if (! $item->on_guarantee) {
            throw new BusinessRuleException(__('This pickup is not on guarantee.'));
        }

        if ($item->status !== PickupStatus::Collected) {
            throw new BusinessRuleException(__('Collect it from the vendor first.'));
        }

        if (min($died, $givenBack, $warehouse, $delivered ?? 0, $amount ?: 0) < 0) {
            throw new BusinessRuleException(__('The quantity cannot be less than zero.'));
        }

        return DB::transaction(function () use ($item, $died, $givenBack, $by, $warehouse, $delivered, $amount): PurchasePlanItem {
            // Two taps at once must not take the same birds off twice.
            PurchasePlanItem::query()->whereKey($item->id)->lockForUpdate()->first();

            $rest = (float) $item->collected_quantity - $died - $givenBack - $warehouse;

            $item->update([
                // Only kept when it is not simply the rest, so it follows a corrected collection.
                'delivered_quantity' => $delivered === null || abs($delivered - $rest) <= 0.02 ? null : round($delivered, 2),
                'warehouse_quantity' => round($warehouse, 2),
                'died_quantity' => round($died, 2),
                'given_back_quantity' => round($givenBack, 2),
                'guarantee_finished_at' => $item->guarantee_finished_at ?? now(),
                ...($amount === false ? [] : ['agreed_amount' => $amount === null ? null : round($amount, 2)]),
            ]);

            $purchase = $item->purchase()->firstOrFail();
            $this->sync($item, $purchase, $by);

            $type = $item->poultry_type;
            Activity::log(
                'pickup.guarantee_finished',
                "Finished the guarantee of {$item->vendor->name}: {$type->format($item->deliveredQuantity())} of {$type->label()} delivered, "
                    ."{$type->format($warehouse)} kept in the warehouse, {$type->format($died)} died, {$type->format($givenBack)} given back (Rs ".number_format((float) $purchase->amount).' to pay)',
                $item,
                user: $by,
            );

            return $item;
        });
    }

    /**
     * Makes the purchase and its stock match the pickup: what we pay the vendor,
     * what came onto the vehicle, and what died, went back or was kept. Used for every
     * pickup, on guarantee or not.
     */
    public function sync(PurchasePlanItem $item, Purchase $purchase, ?User $by = null): void
    {
        $died = (float) $item->died_quantity;
        $givenBack = (float) $item->given_back_quantity;

        if ($item->guarantee_finished_at !== null && $item->deliveredQuantity() + (float) $item->warehouse_quantity + $died + $givenBack > (float) $item->collected_quantity + 0.02) {
            throw new BusinessRuleException(__('This is more than was collected (:quantity).', [
                'quantity' => $item->poultry_type->format($item->collected_quantity),
            ]));
        }

        $purchase->update(['quantity' => $item->payableQuantity(), 'amount' => $item->payableAmount()]);
        $purchase->setRelation('pickup', $item);

        // Removes everything this purchase wrote before, and puts the collected birds back.
        $this->stock->syncPurchase($purchase);

        if ($item->guarantee_finished_at === null) {
            return;
        }

        $this->takeOff($item, $purchase, StockMovementType::VendorReturn, $givenBack, $item->vendor->name, $by);
        $this->takeOff($item, $purchase, StockMovementType::Loss, $died - min($died, $this->alreadyGone($item)), "Dead birds (guarantee, {$item->vendor->name})", $by);
        $this->keep($item, $purchase, $by);
    }

    /**
     * What we keep goes from the vehicle into the warehouse. Unloaded there
     * already: nothing to move. Anything still missing (it was written off when
     * the trip ended, or miscounted) is a correction, so the warehouse has
     * exactly what was typed.
     */
    private function keep(PurchasePlanItem $item, Purchase $purchase, ?User $by): void
    {
        $rest = (float) $item->warehouse_quantity;

        // Without a trip it went straight into the warehouse.
        if ($rest < 0.01 || $item->trip === null) {
            return;
        }

        $unloaded = $this->unloaded($item);

        $write = fn (StockMovementType $type, float $quantity, float $vehicle, int $trip) => StockMovement::create([
            'movement_date' => $item->guarantee_finished_at->toDateString(),
            'poultry_type' => $item->poultry_type,
            'type' => $type,
            'quantity' => $quantity,
            'warehouse_change' => $quantity,
            'vehicle_change' => $vehicle,
            'trip_id' => $trip,
            'purchase_id' => $purchase->id,
            'reason' => "Kept (guarantee, {$item->vendor->name})",
            'created_by' => $by?->id,
        ]);

        foreach ($this->onVehicles($item) as $tripId => $left) {
            $part = round(min($rest, $left), 2);

            if ($part >= 0.01) {
                $write(StockMovementType::Returned, $part, -$part, $tripId);
                $rest = round($rest - $part, 2);
            }
        }

        $rest = round($rest - $unloaded, 2);

        if ($rest >= 0.01) {
            $write(StockMovementType::Adjustment, $rest, 0, $item->trip->id);
        }
    }

    /**
     * What was probably delivered, what died and what is left, from what the trip
     * shows. Filled in on the form; the person corrects it. "left" goes to the
     * warehouse or back to the vendor: the person says which. App versions that
     * do not know "left" offer it as given back. "open_orders": deliveries of the
     * trip still to do, so more may be sold.
     *
     * @return array{delivered: float, warehouse: float, died: float, given_back: float, left: float, open_orders: int}
     */
    public function suggestion(PurchasePlanItem $item): array
    {
        $collected = (float) $item->collected_quantity;
        $trips = $this->trips($item);

        // Without a trip it went into the warehouse with everything else: nothing to go by.
        $left = $trips->isEmpty() ? 0.0 : $this->onVehicles($item)->sum() + $this->unloaded($item);
        $left = round(min($collected, $left), 2);
        $died = round(min($collected - $left, $this->alreadyGone($item)), 2);

        return [
            'delivered' => round($collected - $left - $died, 2),
            'warehouse' => 0.0,
            'died' => $died,
            'given_back' => $left,
            'left' => $left,
            'open_orders' => $trips->isEmpty() ? 0 : $trips->toQuery()
                ->withCount(['orders' => fn (Builder $q) => $q->whereIn('status', OrderStatus::open())])
                ->get()->sum('orders_count'),
        ];
    }

    /** Takes a quantity off the vehicle; what is not there any more off the warehouse it was unloaded in. */
    private function takeOff(PurchasePlanItem $item, Purchase $purchase, StockMovementType $type, float $quantity, string $reason, ?User $by): void
    {
        $rest = round($quantity, 2);

        $write = function (float $quantity, ?int $vehicleTrip) use ($item, $purchase, $type, $reason, $by): void {
            StockMovement::create([
                'movement_date' => $item->guarantee_finished_at->toDateString(),
                'poultry_type' => $item->poultry_type,
                'type' => $type,
                'quantity' => $quantity,
                'warehouse_change' => $vehicleTrip === null ? -$quantity : 0,
                'vehicle_change' => $vehicleTrip === null ? 0 : -$quantity,
                'trip_id' => $vehicleTrip ?? $item->trip_id,
                'purchase_id' => $purchase->id,
                'reason' => $reason,
                'created_by' => $by?->id,
            ]);
        };

        foreach ($this->onVehicles($item) as $tripId => $left) {
            $part = round(min($rest, $left), 2);

            if ($part >= 0.01) {
                $write($part, $tripId);
                $rest = round($rest - $part, 2);
            }
        }

        $part = round(min($rest, $this->unloaded($item)), 2);

        if ($part >= 0.01) {
            $write($part, null);
        }
    }

    /**
     * The trips that carried it: the one that collected, and the other drivers of
     * that vehicle that day, who may have taken it over.
     *
     * @return Collection<int, Trip>
     */
    private function trips(PurchasePlanItem $item): Collection
    {
        $trip = $item->trip;

        return $trip === null
            ? new Collection
            : $trip->sameVehicle()->get()->prepend($trip);
    }

    /**
     * What each of those trips still has on the vehicle.
     *
     * @return BaseCollection<int, float> trip id => quantity
     */
    private function onVehicles(PurchasePlanItem $item): BaseCollection
    {
        /** @var BaseCollection<int, float> $left */
        $left = new BaseCollection;

        foreach ($this->trips($item) as $trip) {
            $balance = $this->stock->tripBalance($trip, $item->poultry_type);

            if ($balance >= 0.01) {
                $left->put($trip->id, $balance);
            }
        }

        return $left;
    }

    /** What those trips unloaded into the warehouse and no guarantee has taken out again, or keeps there. */
    private function unloaded(PurchasePlanItem $item): float
    {
        $trips = $this->trips($item);

        if ($trips->isEmpty()) {
            return max(0.0, $this->stock->warehouseBalance($item->poultry_type));
        }

        $others = $this->others($item, $trips->modelKeys());
        // Kept by the other guarantees of these trips, without what was no part of the unloading.
        $keptByOthers = (float) (clone $others)->sum('warehouse_quantity') - $this->moved($others, StockMovementType::Adjustment);

        return max(0.0, round((float) StockMovement::query()
            ->whereIn('trip_id', $trips->modelKeys())
            ->where('poultry_type', $item->poultry_type)
            ->where(fn (Builder $q) => $q
                ->where('type', StockMovementType::Returned)
                ->orWhere(fn (Builder $q) => $q
                    ->whereNotNull('purchase_id')
                    ->whereIn('type', [StockMovementType::VendorReturn, StockMovementType::Loss])))
            ->sum('warehouse_change') - $keptByOthers, 2));
    }

    /**
     * The other guarantees finished on these trips, same type.
     *
     * @param  array<int, int>  $trips
     * @return Builder<PurchasePlanItem>
     */
    private function others(PurchasePlanItem $item, array $trips): Builder
    {
        return PurchasePlanItem::query()
            ->whereKeyNot($item->id)
            ->whereIn('trip_id', $trips)
            ->where('poultry_type', $item->poultry_type)
            ->whereNotNull('guarantee_finished_at');
    }

    /**
     * What those guarantees wrote with this movement type. Adjustment = put into the
     * warehouse though the trips had not unloaded it (see keep).
     *
     * @param  Builder<PurchasePlanItem>  $items
     */
    private function moved(Builder $items, StockMovementType $type): float
    {
        return (float) StockMovement::query()
            ->whereIn('purchase_id', Purchase::query()->whereIn('purchase_plan_item_id', (clone $items)->select('id'))->select('id'))
            ->where('type', $type)
            ->sum('quantity');
    }

    /**
     * Birds of those trips that are off the stock already: written off as a loss
     * on the way, or dead at the customer after the delivery. Less what another
     * guarantee pickup of the same trips counted as its dead.
     */
    private function alreadyGone(PurchasePlanItem $item): float
    {
        $trips = $this->trips($item)->modelKeys();

        if ($trips === []) {
            return 0.0;
        }

        $lost = (float) StockMovement::query()
            ->whereIn('trip_id', $trips)
            ->where('poultry_type', $item->poultry_type)
            ->where('type', StockMovementType::Loss)
            ->whereNull('purchase_id')
            ->sum('quantity');

        $deadAtCustomers = (float) OrderItem::query()
            ->where('poultry_type', $item->poultry_type)
            ->whereHas('order', fn (Builder $q) => $q->whereIn('trip_id', $trips)->whereIn('status', OrderStatus::delivered()))
            ->sum('dead_quantity');

        $others = $this->others($item, $trips);
        $countedByOthers = (float) (clone $others)->sum('died_quantity')
            - $this->moved($others, StockMovementType::Loss)
            + $this->moved($others, StockMovementType::Adjustment);

        return max(0.0, round($lost + $deadAtCustomers - $countedByOthers, 2));
    }
}
