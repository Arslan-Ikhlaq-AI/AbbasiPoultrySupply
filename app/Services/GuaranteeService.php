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
 * we pay only for what was delivered. Birds that died or could not be sold are
 * the vendor's loss.
 *
 *   collected              on the vehicle like any pickup; the vendor is owed nothing yet
 *   guarantee finished     someone says how much died and how much went back to the
 *                          vendor; the rest was delivered, and is what we owe
 *
 * It can be finished at any time, by the driver or the office, before or after
 * the trip ended. So each bird is taken off from where it is now, and never twice:
 * the vehicle, else the warehouse it was unloaded in, else nothing (it was
 * written off already, or died at the customer).
 */
class GuaranteeService
{
    public function __construct(private readonly StockService $stock) {}

    /** Finish the guarantee, or correct what was entered before. Quantities in kg / pieces. */
    public function finish(PurchasePlanItem $item, float $died, float $givenBack, ?User $by = null): PurchasePlanItem
    {
        if (! $item->on_guarantee) {
            throw new BusinessRuleException(__('This pickup is not on guarantee.'));
        }

        if ($item->status !== PickupStatus::Collected) {
            throw new BusinessRuleException(__('Collect it from the vendor first.'));
        }

        if ($died < 0 || $givenBack < 0) {
            throw new BusinessRuleException(__('The quantity cannot be less than zero.'));
        }

        return DB::transaction(function () use ($item, $died, $givenBack, $by): PurchasePlanItem {
            // Two taps at once must not take the same birds off twice.
            PurchasePlanItem::query()->whereKey($item->id)->lockForUpdate()->first();

            $item->update([
                'died_quantity' => round($died, 2),
                'given_back_quantity' => round($givenBack, 2),
                'guarantee_finished_at' => $item->guarantee_finished_at ?? now(),
            ]);

            $purchase = $item->purchase()->firstOrFail();
            $this->sync($item, $purchase, $by);

            $type = $item->poultry_type;
            Activity::log(
                'pickup.guarantee_finished',
                "Finished the guarantee of {$item->vendor->name}: {$type->format($item->payableQuantity())} of {$type->label()} delivered, "
                    ."{$type->format($died)} died, {$type->format($givenBack)} given back (Rs ".number_format((float) $purchase->amount).' to pay)',
                $item,
                user: $by,
            );

            return $item;
        });
    }

    /**
     * Makes the purchase and its stock match the pickup: what we pay the vendor,
     * what came onto the vehicle, and what died or went back. Used for every
     * pickup, on guarantee or not.
     */
    public function sync(PurchasePlanItem $item, Purchase $purchase, ?User $by = null): void
    {
        $died = (float) $item->died_quantity;
        $givenBack = (float) $item->given_back_quantity;

        if ($item->guarantee_finished_at !== null && $died + $givenBack > (float) $item->collected_quantity + 0.02) {
            throw new BusinessRuleException(__('More cannot die or go back than was collected (:quantity).', [
                'quantity' => $item->poultry_type->format($item->collected_quantity),
            ]));
        }

        $quantity = $item->payableQuantity();
        $purchase->update(['quantity' => $quantity, 'amount' => round($quantity * (float) $purchase->rate, 2)]);
        $purchase->setRelation('pickup', $item);

        // Removes everything this purchase wrote before, and puts the collected birds back.
        $this->stock->syncPurchase($purchase);

        if ($item->guarantee_finished_at === null) {
            return;
        }

        $this->takeOff($item, $purchase, StockMovementType::VendorReturn, $givenBack, $item->vendor->name, $by);
        $this->takeOff($item, $purchase, StockMovementType::Loss, $died - min($died, $this->alreadyGone($item)), "Dead birds (guarantee, {$item->vendor->name})", $by);
    }

    /**
     * What probably died and what is left to give back, from what the trip shows.
     * Filled in on the form; the person corrects it. "open_orders": deliveries of
     * the trip still to do, so more may be sold.
     *
     * @return array{died: float, given_back: float, open_orders: int}
     */
    public function suggestion(PurchasePlanItem $item): array
    {
        $collected = (float) $item->collected_quantity;
        $trips = $this->trips($item);

        // Without a trip it went into the warehouse with everything else: nothing to go by.
        $left = $trips->isEmpty() ? 0.0 : $this->onVehicles($item)->sum() + $this->unloaded($item);
        $givenBack = round(min($collected, $left), 2);

        return [
            'died' => round(min($collected - $givenBack, $this->alreadyGone($item)), 2),
            'given_back' => $givenBack,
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

    /** What those trips unloaded into the warehouse and no guarantee has taken out again. */
    private function unloaded(PurchasePlanItem $item): float
    {
        $trips = $this->trips($item);

        if ($trips->isEmpty()) {
            return max(0.0, $this->stock->warehouseBalance($item->poultry_type));
        }

        return max(0.0, round((float) StockMovement::query()
            ->whereIn('trip_id', $trips->modelKeys())
            ->where('poultry_type', $item->poultry_type)
            ->where(fn (Builder $q) => $q
                ->where('type', StockMovementType::Returned)
                ->orWhere(fn (Builder $q) => $q
                    ->whereNotNull('purchase_id')
                    ->whereIn('type', [StockMovementType::VendorReturn, StockMovementType::Loss])))
            ->sum('warehouse_change'), 2));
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

        $others = PurchasePlanItem::query()
            ->whereKeyNot($item->id)
            ->whereIn('trip_id', $trips)
            ->where('poultry_type', $item->poultry_type)
            ->whereNotNull('guarantee_finished_at');

        $countedByOthers = (float) (clone $others)->sum('died_quantity')
            - (float) StockMovement::query()
                ->whereIn('purchase_id', Purchase::query()->whereIn('purchase_plan_item_id', (clone $others)->select('id'))->select('id'))
                ->where('type', StockMovementType::Loss)
                ->sum('quantity');

        return max(0.0, round($lost + $deadAtCustomers - $countedByOthers, 2));
    }
}
