<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PlanStatus;
use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Enums\TripStatus;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\PickupResource;
use App\Http\Resources\PurchasePlanResource;
use App\Models\DailyRate;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use App\Support\Farm;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * The daily purchase plan: who we buy from, how much, and who collects it.
 *
 * Giving is sending: a pickup shows on the driver's phone as soon as it has a
 * driver and a rate (see push). There is no separate "confirm" or "send" step
 * in the office any more; confirm(), reopen() and send() are kept for systems
 * that still call them through the API.
 */
class PurchasePlanService
{
    private const array NO_GUARANTEE_RESULT = [
        'delivered_quantity' => null, 'warehouse_quantity' => null, 'died_quantity' => null,
        'given_back_quantity' => null, 'agreed_amount' => null, 'guarantee_finished_at' => null,
    ];

    public function __construct(
        private readonly StockService $stock,
        private readonly GuaranteeService $guarantee,
        private readonly WebhookDispatcher $webhooks,
    ) {}

    public function forDate(string $date): PurchasePlan
    {
        return PurchasePlan::firstOrCreate(['plan_date' => $date]);
    }

    /**
     * Add a pickup to the plan. When no rate is given, the vendor's rate for
     * that day and type is used. $onGuarantee: the vendor is paid only for what
     * is delivered (see GuaranteeService).
     */
    public function addItem(PurchasePlan $plan, Vendor $vendor, PoultryType $type, float $quantity, ?float $rate = null, ?Trip $trip = null, ?string $note = null, bool $onGuarantee = false): PurchasePlanItem
    {
        $this->assertQuantity($quantity);
        $this->assertTripDate($plan, $trip);

        $dayRate = $this->dayRate($vendor, $type, $plan->plan_date);
        $rate ??= $dayRate === null ? null : (float) $dayRate->rate;

        $item = $plan->items()->create([
            'vendor_id' => $vendor->id,
            'poultry_type' => $type,
            'quantity' => $quantity,
            'rate' => $rate,
            'on_guarantee' => $onGuarantee,
            'trip_id' => $trip?->id,
            'note' => $note,
            // Where to collect: the farm the vendor named with the day's rate.
            ...($dayRate === null ? [] : Farm::of($dayRate)->columns()),
        ]);

        $this->push($plan);

        return $item->refresh();
    }

    /** @param  bool|null  $onGuarantee  null = leave it as it is */
    public function updateItem(PurchasePlanItem $item, float $quantity, ?float $rate, ?string $note = null, ?bool $onGuarantee = null): PurchasePlanItem
    {
        $this->assertPending($item);
        $this->assertQuantity($quantity);

        // No rate typed: keep the one it had, or fall back to the vendor's rate for the day.
        $rate ??= $item->rate !== null
            ? (float) $item->rate
            : $this->vendorRate($item->vendor, $item->poultry_type, $item->plan->plan_date);

        $item->update([
            'quantity' => $quantity,
            'rate' => $rate,
            'note' => $note,
            'on_guarantee' => $onGuarantee ?? $item->on_guarantee,
        ]);

        // A rate typed in now may be all the driver was waiting for.
        $this->push($item->plan);

        return $item->refresh();
    }

    public function removeItem(PurchasePlanItem $item): void
    {
        $this->assertPending($item);

        $item->delete();
    }

    /** Give a pickup to a driver (or take it away with null). */
    public function assign(PurchasePlanItem $item, ?Trip $trip): PurchasePlanItem
    {
        $this->assertPending($item);
        $this->assertTripDate($item->plan, $trip);

        // A new driver has not seen it yet: it goes to their phone now (see push).
        $item->update([
            'trip_id' => $trip?->id,
            'sent_at' => $item->trip_id === $trip?->id ? $item->sent_at : null,
        ]);

        $this->push($item->plan);

        return $item->refresh();
    }

    /**
     * Give several pickups of the plan to one driver at once. With no ids, every
     * pickup still to collect that has no driver yet. Returns how many changed.
     *
     * @param  list<int>|null  $itemIds
     */
    public function assignMany(PurchasePlan $plan, Trip $trip, ?array $itemIds = null): int
    {
        $this->assertTripDate($plan, $trip);

        $query = $plan->items()->where('status', PickupStatus::Pending);

        $itemIds === null
            ? $query->whereNull('trip_id')
            : $query->whereIn('id', $itemIds);

        // Pickups that change driver go to the new one's phone (see push).
        $query->where(fn ($q) => $q->whereNull('trip_id')->orWhere('trip_id', '!=', $trip->id));

        $count = $query->update(['trip_id' => $trip->id, 'sent_at' => null]);

        $this->push($plan);

        return $count;
    }

    /**
     * Giving is sending. Every pickup of the plan that is ready (still to
     * collect, with a driver and a rate) and not on its driver's phone yet goes
     * there now. Called after anything that can make a pickup ready: added,
     * given to a driver, or its rate typed in. One without a rate waits.
     *
     * @return int how many pickups went out
     */
    public function push(PurchasePlan $plan, ?User $by = null): int
    {
        $ready = $plan->items()
            ->where('status', PickupStatus::Pending)
            ->whereNull('sent_at')
            ->whereNotNull('trip_id')
            ->whereNotNull('rate')
            ->get();

        if ($ready->isEmpty()) {
            return 0;
        }

        $firstTime = $plan->sent_at === null;
        $newlyConfirmed = ! $plan->isConfirmed();

        DB::transaction(function () use ($plan, $ready, $newlyConfirmed, $by) {
            PurchasePlanItem::query()->whereKey($ready->modelKeys())->update(['sent_at' => now()]);

            // Something is with a driver, so the plan counts as confirmed and sent.
            $plan->update([
                'sent_at' => now(),
                ...($newlyConfirmed ? [
                    'status' => PlanStatus::Confirmed,
                    'confirmed_by' => $by->id ?? Auth::id(),
                    'confirmed_at' => now(),
                ] : []),
            ]);

            Trip::query()
                ->whereIn('id', $ready->pluck('trip_id')->unique())
                ->where('status', TripStatus::Planned)
                ->update(['status' => TripStatus::Dispatched, 'dispatched_at' => now()]);
        });

        Activity::log(
            'plan.sent',
            $firstTime
                ? "Sent the purchase plan for {$plan->plan_date} to the drivers ({$ready->count()} pickup(s))"
                : "Sent {$ready->count()} new pickup(s) of the purchase plan for {$plan->plan_date} to the drivers",
            $plan,
            user: $by,
        );

        if ($newlyConfirmed) {
            $this->webhooks->dispatch(WebhookEvent::PurchasePlanConfirmed, ['plan' => $this->payload($plan)]);
        }

        $this->webhooks->dispatch(WebhookEvent::PurchasePlanSent, ['plan' => $this->payload($plan)]);

        return $ready->count();
    }

    /**
     * Kept for the API. The office no longer confirms a plan: it counts as
     * confirmed as soon as a pickup goes to a driver (see push).
     */
    public function confirm(PurchasePlan $plan, ?User $by = null): PurchasePlan
    {
        if ($plan->items()->where('status', '!=', PickupStatus::Cancelled)->doesntExist()) {
            throw new BusinessRuleException(__('Add at least one vendor to the plan before confirming it.'));
        }

        if ($plan->items()->whereNull('rate')->where('status', PickupStatus::Pending)->exists()) {
            throw new BusinessRuleException(__('Enter the rate for every vendor before confirming the plan.'));
        }

        if ($plan->isConfirmed()) {
            return $plan;
        }

        $plan->update([
            'status' => PlanStatus::Confirmed,
            'confirmed_by' => $by?->id,
            'confirmed_at' => now(),
        ]);

        Activity::log('plan.confirmed', "Confirmed the purchase plan for {$plan->plan_date}", $plan, user: $by);

        $this->webhooks->dispatch(WebhookEvent::PurchasePlanConfirmed, ['plan' => $this->payload($plan)]);

        return $plan;
    }

    /**
     * Kept for the API. Nothing depends on the status any more: a plan can be
     * changed at any time, and pickups already sent stay on the drivers' phones.
     */
    public function reopen(PurchasePlan $plan): PurchasePlan
    {
        $plan->update(['status' => PlanStatus::Draft, 'confirmed_by' => null, 'confirmed_at' => null]);

        return $plan;
    }

    /**
     * Kept for the API. Pickups go to the drivers by themselves (see push), so
     * this only checks that none is left behind, and says what is missing.
     */
    public function send(PurchasePlan $plan, ?User $by = null): PurchasePlan
    {
        $this->push($plan, $by);

        $waiting = $plan->items()->where('status', PickupStatus::Pending)->whereNull('sent_at');

        if ((clone $waiting)->whereNull('trip_id')->exists()) {
            throw new BusinessRuleException(__('Choose a driver for every pickup before sending the plan.'));
        }

        if ((clone $waiting)->whereNull('rate')->exists()) {
            throw new BusinessRuleException(__('Enter the rate for every vendor before sending the plan.'));
        }

        return $plan;
    }

    /**
     * Kept for the API (see TripService::send). The pickups of one trip are on
     * the driver's phone already; those without a rate still wait.
     *
     * @return array{sent: int, waiting: int}
     */
    public function sendTrip(Trip $trip, ?User $by = null): array
    {
        $trip->assertNotEnded();

        $waiting = $trip->pickups()->where('status', PickupStatus::Pending)->whereNull('sent_at');
        $before = (clone $waiting)->count();

        PurchasePlan::query()
            ->findMany((clone $waiting)->distinct()->pluck('purchase_plan_id'))
            ->each(fn (PurchasePlan $plan) => $this->push($plan, $by));

        $after = (clone $waiting)->count();

        return ['sent' => $before - $after, 'waiting' => $after];
    }

    /**
     * The driver (or the office) says: "I collected this much from the vendor".
     * Creates the purchase, puts the stock on the vehicle and tells the mobile side.
     *
     * @param  bool|null  $onGuarantee  the vendor may only say it at the farm; null = as it was planned
     */
    public function collect(PurchasePlanItem $item, float $quantity, ?User $by = null, ?string $note = null, ?bool $onGuarantee = null): PurchasePlanItem
    {
        $this->assertQuantity($quantity);

        if ($item->status === PickupStatus::Cancelled) {
            throw new BusinessRuleException(__('This pickup was cancelled.'));
        }

        if ($item->rate === null) {
            throw new BusinessRuleException(__('Enter the rate for this pickup first.'));
        }

        return DB::transaction(function () use ($item, $quantity, $by, $note, $onGuarantee) {
            $onGuarantee ??= $item->on_guarantee;

            $item->update([
                'status' => PickupStatus::Collected,
                'collected_quantity' => $quantity,
                'collected_at' => now(),
                'collected_by' => $by?->id,
                'note' => $note ?? $item->note,
                'on_guarantee' => $onGuarantee,
                ...($onGuarantee ? [] : self::NO_GUARANTEE_RESULT),
            ]);

            $purchase = Purchase::updateOrCreate(
                ['purchase_plan_item_id' => $item->id],
                [
                    'vendor_id' => $item->vendor_id,
                    'purchase_date' => $item->plan->plan_date,
                    'poultry_type' => $item->poultry_type,
                    // What we pay for: on guarantee nothing until it is finished (sync fills both).
                    'quantity' => $quantity,
                    'rate' => $item->rate,
                    'amount' => 0,
                    'kind' => PurchaseKind::Daily,
                    'trip_id' => $item->trip_id,
                    'created_by' => $by?->id,
                ],
            );

            $this->guarantee->sync($item, $purchase, $by);
            $this->markOrdersCollected($item);

            Activity::log(
                'pickup.collected',
                "Collected {$item->poultry_type->format($quantity)} of {$item->poultry_type->label()} from {$item->vendor->name}".($onGuarantee ? ' on guarantee' : ''),
                $item,
                user: $by,
            );

            $this->webhooks->dispatch(WebhookEvent::PickupCollected, [
                'pickup' => (new PickupResource($item->load('vendor', 'trip.driver', 'trip.vehicle')))->resolve(),
                'plan_date' => $item->plan->plan_date,
                'amount' => (float) $purchase->amount,
            ]);

            return $item;
        });
    }

    /** Undo "collected" (entered by mistake). */
    public function undoCollect(PurchasePlanItem $item): PurchasePlanItem
    {
        if ($item->status !== PickupStatus::Collected) {
            return $item;
        }

        return DB::transaction(function () use ($item) {
            Purchase::query()->where('purchase_plan_item_id', $item->id)->get()
                ->each(fn (Purchase $purchase) => $this->stock->forgetPurchase($purchase));

            $item->update([
                'status' => PickupStatus::Pending,
                'collected_quantity' => null,
                'collected_at' => null,
                'collected_by' => null,
                ...self::NO_GUARANTEE_RESULT,
            ]);

            Activity::log('pickup.reopened', "Undid the collection from {$item->vendor->name}", $item);

            return $item;
        });
    }

    /**
     * Fill the plan by itself. For every type, what customers ordered and the
     * warehouse does not cover is added as one pickup from the cheapest vendor
     * of the day (among those ticked on the rates page, when any is ticked).
     * The person then only corrects numbers or splits a pickup.
     *
     * @param  array<string, float>  $demand  ordered per type (kg / pieces)
     * @param  array<string, array{warehouse: float, vehicle: float}>  $balances
     * @return array{added: list<PurchasePlanItem>, no_rate: list<PoultryType>}
     */
    public function fill(PurchasePlan $plan, array $demand, array $balances): array
    {
        $added = [];
        $noRate = [];

        DB::transaction(function () use ($plan, $demand, $balances, &$added, &$noRate): void {
            foreach (PoultryType::cases() as $type) {
                $ordered = (float) ($demand[$type->value] ?? 0);

                $planned = (float) $plan->items()
                    ->where('poultry_type', $type)
                    ->where('status', '!=', PickupStatus::Cancelled)
                    ->get()
                    ->sum(fn (PurchasePlanItem $i) => (float) ($i->status === PickupStatus::Collected ? $i->collected_quantity : $i->quantity));

                $missing = round(
                    $ordered
                    - $this->fromStock($plan, $type, $ordered, (float) ($balances[$type->value]['warehouse'] ?? 0))
                    + (float) $plan->stockOption($type)['extra']
                    - $planned,
                    2,
                );

                if ($missing < 0.01) {
                    continue;
                }

                $rates = DailyRate::query()
                    ->with('vendor')
                    ->where('poultry_type', $type)
                    ->settlingOn($plan->plan_date)
                    ->whereHas('vendor', fn ($q) => $q->where('is_active', true))
                    ->orderBy('rate')
                    ->orderBy('id')
                    ->get();

                $cheapest = $rates->firstWhere('is_selected', true) ?? $rates->first();

                if ($cheapest === null) {
                    $noRate[] = $type;

                    continue;
                }

                $added[] = $this->addItem($plan, $cheapest->vendor, $type, $missing);
            }
        });

        return ['added' => $added, 'no_rate' => $noRate];
    }

    public function cancelItem(PurchasePlanItem $item): PurchasePlanItem
    {
        $this->assertPending($item);

        $item->update(['status' => PickupStatus::Cancelled]);

        return $item;
    }

    /**
     * How the plan uses the warehouse for one type (see PurchasePlan::stockOption):
     * skip it, use all of it (auto) or only $use, and buy $extra more for it.
     * Quantities are in kg / pieces.
     */
    public function setStockOption(PurchasePlan $plan, PoultryType $type, string $mode, ?float $use = null, float $extra = 0, ?User $by = null): PurchasePlan
    {
        if (! in_array($mode, ['auto', 'skip', 'custom'], true)) {
            throw new BusinessRuleException(__('Choose how to use the warehouse stock.'));
        }

        if ($mode === 'custom' && ($use === null || $use < 0)) {
            throw new BusinessRuleException(__('Enter how much to take from the warehouse.'));
        }

        if ($extra < 0) {
            throw new BusinessRuleException(__('Enter a quantity greater than zero.'));
        }

        $options = $plan->stock_options ?? [];
        $options[$type->value] = [
            'mode' => $mode,
            'use' => $mode === 'custom' ? round((float) $use, 2) : null,
            'extra' => round($extra, 2),
        ];

        $plan->update(['stock_options' => $options]);

        $text = match ($mode) {
            'skip' => 'not use warehouse stock',
            'custom' => 'use '.$type->format($use).' from the warehouse',
            default => 'use warehouse stock first',
        };

        Activity::log(
            'plan.stock',
            "Set the plan for {$plan->plan_date} to {$text} for {$type->label()}"
                .($extra > 0 ? " and buy {$type->format($extra)} extra for the warehouse" : ''),
            $plan,
            user: $by,
        );

        return $plan;
    }

    /**
     * What the plan takes from the warehouse for one type, after the person's
     * choice: never more than is there, nor more than customers ordered.
     */
    public function fromStock(PurchasePlan $plan, PoultryType $type, float $ordered, float $inWarehouse): float
    {
        $option = $plan->stockOption($type);
        $available = max(0, $inWarehouse);

        $wanted = match ($option['mode']) {
            'skip' => 0,
            'custom' => (float) $option['use'],
            default => $available,
        };

        return round(max(0, min($wanted, $available, $ordered)), 2);
    }

    /** The vendor's rate that settles on a day, for a type, when they sent one. */
    public function vendorRate(Vendor $vendor, PoultryType $type, string $date): ?float
    {
        $rate = $this->dayRate($vendor, $type, $date)?->rate;

        return $rate === null ? null : (float) $rate;
    }

    private function dayRate(Vendor $vendor, PoultryType $type, string $date): ?DailyRate
    {
        return DailyRate::query()
            ->where('vendor_id', $vendor->id)
            ->where('poultry_type', $type)
            ->settlingOn($date)
            ->first();
    }

    /**
     * Once a driver has collected everything on their list, their waiting
     * orders move to "collected from vendor".
     */
    private function markOrdersCollected(PurchasePlanItem $item): void
    {
        if ($item->trip_id === null) {
            return;
        }

        $stillWaiting = PurchasePlanItem::query()
            ->where('trip_id', $item->trip_id)
            ->where('status', PickupStatus::Pending)
            ->exists();

        if (! $stillWaiting) {
            Order::query()
                ->where('trip_id', $item->trip_id)
                ->where('status', OrderStatus::Pending)
                ->update(['status' => OrderStatus::Collected]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(PurchasePlan $plan): array
    {
        return (new PurchasePlanResource($plan->load('items.vendor', 'items.trip.driver', 'items.trip.vehicle')))->resolve();
    }

    private function assertPending(PurchasePlanItem $item): void
    {
        if ($item->status !== PickupStatus::Pending) {
            throw new BusinessRuleException(__('This pickup is already collected or cancelled and cannot be changed.'));
        }
    }

    private function assertQuantity(float $quantity): void
    {
        if ($quantity <= 0) {
            throw new BusinessRuleException(__('Enter a quantity greater than zero.'));
        }
    }

    /** A trip collects from the day it is made up to its delivery day. */
    private function assertTripDate(PurchasePlan $plan, ?Trip $trip): void
    {
        if ($trip && ($plan->plan_date < $trip->created_date || $plan->plan_date > $trip->trip_date)) {
            throw new BusinessRuleException(__('This trip is for a different day.'));
        }

        $trip?->assertNotEnded();
    }
}
