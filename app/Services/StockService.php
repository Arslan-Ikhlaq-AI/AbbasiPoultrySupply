<?php

namespace App\Services;

use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Enums\StockMovementType;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\StockMovementResource;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Purchase;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Stock is kept in two places: on vehicles (with the drivers) and in the warehouse.
 *
 *   collected from a vendor    vehicle +      (no driver: warehouse +)
 *   bulk purchase              warehouse +
 *   delivered to a customer    vehicle -      (no driver: warehouse -)
 *   loaded from warehouse      warehouse -, vehicle +
 *   returned unsold            vehicle -, warehouse +
 *   vehicle changes driver     vehicle - on the first trip, vehicle + on the next (same vehicle)
 *   taken from another vehicle vehicle - on that trip, vehicle + on this one (see TripTransferService)
 *   loss / adjustment          whichever place it happened
 *   given back to the vendor   whichever place it was (taken on guarantee, see GuaranteeService)
 *
 * Purchases and deliveries write their own movements (syncPurchase / syncDelivery),
 * so the balance always follows what really happened.
 */
class StockService
{
    /** The reason saved on the loss when a bulk purchase arrives short. */
    public const SHORT_ON_ARRIVAL = 'Short on arrival';

    /**
     * Birds weighed less at the end than they should by the standard. Both
     * reasons start with "Weight loss", so the stock report adds them up there.
     */
    public const SHORT_AT_DELIVERY = 'Weight loss: the vehicle had less than the order';

    public const SHORT_AT_UNLOADING = 'Weight loss: less came off the vehicle than it should have';

    public function __construct(private readonly WebhookDispatcher $webhooks) {}

    /**
     * @return array<string, array{warehouse: float, vehicle: float}>
     */
    public function balances(): array
    {
        $rows = StockMovement::query()
            ->selectRaw('poultry_type as kind, SUM(warehouse_change) as warehouse, SUM(vehicle_change) as vehicle')
            ->groupBy('poultry_type')
            ->toBase()
            ->get()
            ->keyBy('kind');

        $balances = [];

        foreach (PoultryType::cases() as $type) {
            $row = $rows->get($type->value);
            $balances[$type->value] = [
                'warehouse' => round((float) ($row->warehouse ?? 0), 2),
                'vehicle' => round((float) ($row->vehicle ?? 0), 2),
            ];
        }

        return $balances;
    }

    public function warehouseBalance(PoultryType $type): float
    {
        return round((float) StockMovement::query()->where('poultry_type', $type)->sum('warehouse_change'), 2);
    }

    /** How much of a type a trip should still have on the vehicle. */
    public function tripBalance(Trip $trip, PoultryType $type): float
    {
        return round((float) StockMovement::query()
            ->where('trip_id', $trip->id)
            ->where('poultry_type', $type)
            ->sum('vehicle_change'), 2);
    }

    /**
     * Stock that went out with a driver and has not been delivered or returned
     * (positive), or was delivered without being collected or loaded (negative).
     *
     * @param  array<int, int>|null  $tripIds  only these trips (null = all of them)
     * @return Collection<int, array{trip_id: int, poultry_type: string, quantity: float}>
     */
    public function unsettledTripStock(?string $date = null, ?array $tripIds = null): Collection
    {
        return StockMovement::query()
            ->selectRaw('trip_id, poultry_type as kind, SUM(vehicle_change) as balance')
            ->whereNotNull('trip_id')
            ->when($date, fn ($q) => $q->whereIn('trip_id', Trip::query()->where('trip_date', $date)->select('id')))
            ->when($tripIds !== null, fn ($q) => $q->whereIn('trip_id', $tripIds ?? []))
            ->groupBy('trip_id', 'poultry_type')
            ->toBase()
            ->get()
            ->filter(fn ($row) => abs((float) $row->balance) >= 0.01)
            ->map(fn ($row) => [
                'trip_id' => (int) $row->trip_id,
                'poultry_type' => (string) $row->kind,
                'quantity' => round((float) $row->balance, 2),
            ])
            ->values();
    }

    /** Latest price paid per kg/piece: used to value the stock. */
    public function unitCost(PoultryType $type): ?float
    {
        $rate = Purchase::query()
            ->where('poultry_type', $type)
            ->orderByDesc('purchase_date')
            ->orderByDesc('id')
            ->value('rate');

        return $rate === null ? null : (float) $rate;
    }

    /** Re-writes the stock movement of a purchase so it matches the purchase. */
    public function syncPurchase(Purchase $purchase): void
    {
        StockMovement::query()->where('purchase_id', $purchase->id)->delete();

        $quantity = $purchase->taken();

        if ($quantity <= 0) {
            return;
        }

        $onVehicle = $purchase->kind === PurchaseKind::Daily && $purchase->trip_id !== null;

        StockMovement::create([
            'movement_date' => $purchase->purchase_date,
            'poultry_type' => $purchase->poultry_type,
            'type' => $purchase->kind === PurchaseKind::Stocking ? StockMovementType::Stocked : StockMovementType::Collected,
            'quantity' => $quantity,
            'warehouse_change' => $onVehicle ? 0 : $quantity,
            'vehicle_change' => $onVehicle ? $quantity : 0,
            'trip_id' => $onVehicle ? $purchase->trip_id : null,
            'purchase_id' => $purchase->id,
            'reason' => $purchase->vendor->name,
            'created_by' => $purchase->created_by,
        ]);

        // Bought more than reached the warehouse: the rest is a loss, kept with
        // the purchase so editing or removing it fixes both together.
        $short = $purchase->shortfall();

        if ($purchase->kind === PurchaseKind::Stocking && $short > 0) {
            StockMovement::create([
                'movement_date' => $purchase->purchase_date,
                'poultry_type' => $purchase->poultry_type,
                'type' => StockMovementType::Loss,
                'quantity' => $short,
                'warehouse_change' => -$short,
                'vehicle_change' => 0,
                'purchase_id' => $purchase->id,
                'reason' => self::SHORT_ON_ARRIVAL,
                'created_by' => $purchase->created_by,
            ]);
        }
    }

    /** Removes a purchase together with the stock it brought in. */
    public function forgetPurchase(Purchase $purchase): void
    {
        StockMovement::query()->where('purchase_id', $purchase->id)->delete();
        $purchase->delete();
    }

    /**
     * Re-writes the stock movement of a delivered order line. A weight loss found
     * at this delivery goes with it (see loss); OrderService::deliver writes it again.
     */
    public function syncDelivery(Order $order, OrderItem $item, ?User $by = null): void
    {
        StockMovement::query()->where('order_item_id', $item->id)->delete();

        $quantity = (float) $item->delivered_quantity;

        if ($quantity <= 0 || ! $order->status->isDelivered()) {
            return;
        }

        $onVehicle = $order->trip_id !== null;

        StockMovement::create([
            'movement_date' => $order->delivered_at?->toDateString() ?? $order->delivery_date,
            'poultry_type' => $item->poultry_type,
            'type' => StockMovementType::Delivered,
            'quantity' => $quantity,
            'warehouse_change' => $onVehicle ? 0 : -$quantity,
            'vehicle_change' => $onVehicle ? -$quantity : 0,
            'trip_id' => $order->trip_id,
            'order_item_id' => $item->id,
            'reason' => $order->customer->name.' '.$order->number(),
            'created_by' => $by?->id,
        ]);
    }

    /** No more can come off a vehicle than is on it (a few grams of rounding aside). */
    public function assertOnVehicle(Trip $trip, PoultryType $type, float $quantity): void
    {
        $left = max(0, $this->tripBalance($trip, $type));

        if ($quantity > $left + 0.02) {
            throw new BusinessRuleException(__('There is only :quantity of :type in the vehicle.', ['quantity' => $type->format($left), 'type' => __($type->label())]));
        }
    }

    /** Unsold stock brought back to the warehouse. */
    public function returnToWarehouse(PoultryType $type, float $quantity, ?Trip $trip = null, ?User $by = null, ?string $note = null, ?string $date = null): StockMovement
    {
        $this->assertPositive($quantity);

        $movement = StockMovement::create([
            'movement_date' => $date ?? today()->toDateString(),
            'poultry_type' => $type,
            'type' => StockMovementType::Returned,
            'quantity' => $quantity,
            'warehouse_change' => $quantity,
            // Without a trip nothing was counted as "on a vehicle", so only the warehouse grows.
            'vehicle_change' => $trip ? -$quantity : 0,
            'trip_id' => $trip?->id,
            'reason' => $note,
            'created_by' => $by?->id,
        ]);

        Activity::log('stock.returned', "Returned {$type->format($quantity)} of {$type->label()} to the warehouse", $movement, user: $by);

        $this->webhooks->dispatch(WebhookEvent::StockReturned, [
            'movement' => (new StockMovementResource($movement->load('trip.driver', 'trip.vehicle')))->resolve(),
            'warehouse_balance' => $this->warehouseBalance($type),
        ]);

        return $movement;
    }

    /**
     * Stock taken out of the warehouse onto a vehicle, for its trip. Counted
     * on the trip's day (the warehouse loses it on that day).
     */
    public function load(PoultryType $type, float $quantity, Trip $trip, ?User $by = null, ?string $note = null): StockMovement
    {
        $this->assertPositive($quantity);
        $trip->assertNotEnded();

        return DB::transaction(function () use ($type, $quantity, $trip, $by, $note): StockMovement {
            // Two people loading at once must not take the same birds twice.
            StockMovement::query()->where('poultry_type', $type)->lockForUpdate()->count();
            $available = $this->warehouseBalance($type);

            if ($quantity > $available + 0.001) {
                throw new BusinessRuleException(__('The warehouse only has :quantity of :type.', ['quantity' => $type->format($available), 'type' => __($type->label())]));
            }

            $movement = StockMovement::create([
                'movement_date' => $trip->trip_date,
                'poultry_type' => $type,
                'type' => StockMovementType::Loaded,
                'quantity' => $quantity,
                'warehouse_change' => -$quantity,
                'vehicle_change' => $quantity,
                'trip_id' => $trip->id,
                'reason' => $note,
                'created_by' => $by?->id,
            ]);

            $trip->loadMissing('driver', 'vehicle');
            Activity::log('stock.loaded', "Loaded {$type->format($quantity)} of {$type->label()} from the warehouse onto {$trip->vehicle->plate_number} ({$trip->driver->name})", $movement, user: $by);

            return $movement;
        });
    }

    /**
     * Take back a warehouse load that was entered by mistake. Only while the
     * birds are still on the vehicle (not delivered or handed on).
     */
    public function unload(StockMovement $movement, ?User $by = null): void
    {
        if ($movement->type !== StockMovementType::Loaded || $movement->trip === null) {
            throw new BusinessRuleException(__('Only stock loaded from the warehouse onto a trip can be taken back.'));
        }

        $type = $movement->poultry_type;

        if ($this->tripBalance($movement->trip, $type) + 0.001 < (float) $movement->quantity) {
            throw new BusinessRuleException(__('Some of these birds were already delivered or handed on, so the load cannot be taken back. Return what is left to the warehouse instead.'));
        }

        $movement->delete();

        Activity::log('stock.unloaded', "Took back {$type->format((float) $movement->quantity)} of {$type->label()} loaded by mistake", $movement->trip, user: $by);
    }

    /**
     * Dead birds, weight loss or missing stock. With $delivery the loss was found
     * at that delivery (the vehicle had less than the order): it belongs to it,
     * and goes away when the delivery is corrected, reopened or deleted.
     */
    public function loss(PoultryType $type, float $quantity, string $reason, ?Trip $trip = null, ?User $by = null, ?string $date = null, ?OrderItem $delivery = null): StockMovement
    {
        $this->assertPositive($quantity);

        $movement = StockMovement::create([
            'movement_date' => $date ?? today()->toDateString(),
            'poultry_type' => $type,
            'type' => StockMovementType::Loss,
            'quantity' => $quantity,
            'warehouse_change' => $trip ? 0 : -$quantity,
            'vehicle_change' => $trip ? -$quantity : 0,
            'trip_id' => $trip?->id,
            'order_item_id' => $delivery?->id,
            'reason' => $reason,
            'created_by' => $by?->id,
        ]);

        Activity::log('stock.loss', "Recorded a loss of {$type->format($quantity)} of {$type->label()}: {$reason}", $movement, user: $by);

        return $movement;
    }

    /**
     * Manual correction: "I counted the warehouse and there is this much".
     * Returns null when the count already matches.
     */
    public function adjustTo(PoultryType $type, float $counted, string $reason, ?User $by = null): ?StockMovement
    {
        if ($counted < 0) {
            throw new BusinessRuleException(__('The counted quantity cannot be less than zero.'));
        }

        return DB::transaction(function () use ($type, $counted, $reason, $by) {
            $current = $this->warehouseBalance($type);
            $difference = round($counted - $current, 2);

            if (abs($difference) < 0.01) {
                return null;
            }

            $movement = StockMovement::create([
                'movement_date' => today()->toDateString(),
                'poultry_type' => $type,
                'type' => StockMovementType::Adjustment,
                'quantity' => abs($difference),
                'warehouse_change' => $difference,
                'vehicle_change' => 0,
                'reason' => $reason,
                'created_by' => $by?->id,
            ]);

            Activity::log(
                'stock.adjusted',
                "Changed {$type->label()} warehouse stock from {$type->format($current)} to {$type->format($counted)}: {$reason}",
                $movement,
                ['from' => $current, 'to' => $counted],
                $by,
            );

            return $movement;
        });
    }

    /**
     * The vehicle goes on with the next driver: whatever of this type is still
     * on it moves from this trip to the next shift's trip. Nothing enters or
     * leaves the warehouse. Returns the movement on the next trip, or null when
     * nothing of this type was left.
     */
    public function handOver(Trip $from, Trip $to, PoultryType $type, ?User $by = null): ?StockMovement
    {
        if ($from->vehicle_id !== $to->vehicle_id || $from->trip_date !== $to->trip_date || $from->is($to)) {
            throw new BusinessRuleException(__('Stock can only be handed to the next driver on the same vehicle.'));
        }

        $balance = $this->tripBalance($from, $type);

        if ($balance < 0.01) {
            return null;
        }

        $from->loadMissing('driver');
        $to->loadMissing('driver');

        return DB::transaction(function () use ($from, $to, $type, $balance, $by): StockMovement {
            $row = fn (Trip $trip, float $change, string $reason) => StockMovement::create([
                'movement_date' => today()->toDateString(),
                'poultry_type' => $type,
                'type' => StockMovementType::Handover,
                'quantity' => $balance,
                'warehouse_change' => 0,
                'vehicle_change' => $change,
                'trip_id' => $trip->id,
                'reason' => $reason,
                'created_by' => $by?->id,
            ]);

            $row($from, -$balance, 'Handed to '.$to->driver->name);

            return $row($to, $balance, 'Taken over from '.$from->driver->name);
        });
    }

    /** Birds go from one vehicle to another on the road. Nothing enters or leaves the warehouse. */
    public function transfer(TripTransfer $transfer, float $quantity, ?User $by = null): void
    {
        $this->assertPositive($quantity);

        $row = fn (Trip $trip, float $change, string $reason) => StockMovement::create([
            'movement_date' => today()->toDateString(),
            'poultry_type' => $transfer->poultry_type,
            'type' => StockMovementType::Handover,
            'quantity' => $quantity,
            'warehouse_change' => 0,
            'vehicle_change' => $change,
            'trip_id' => $trip->id,
            'trip_transfer_id' => $transfer->id,
            'reason' => $reason,
            'created_by' => $by?->id,
        ]);

        // VehicleStockService reads the name back from these words.
        $row($transfer->from, -$quantity, 'Handed to '.$transfer->to->label());
        $row($transfer->to, $quantity, 'Taken over from '.$transfer->from->label());
    }

    /**
     * What the drivers before this one on the vehicle that day still have on it,
     * the earliest first. It is on the vehicle this driver takes over.
     *
     * @return Collection<int, array{trip: Trip, poultry_type: PoultryType, quantity: float}>
     */
    public function leftByEarlierShifts(Trip $trip): Collection
    {
        $earlier = $trip->sameVehicle()->where('shift', '<', $trip->shift)->with('driver')->get();

        if ($earlier->isEmpty()) {
            return new Collection;
        }

        $balances = $this->unsettledTripStock(null, $earlier->modelKeys())
            ->filter(fn (array $row) => $row['quantity'] > 0)
            ->groupBy('trip_id');

        return $earlier
            ->flatMap(fn (Trip $from) => collect($balances->get($from->id, []))->map(fn (array $row) => [
                'trip' => $from,
                'poultry_type' => PoultryType::from($row['poultry_type']),
                'quantity' => (float) $row['quantity'],
            ]))
            ->values()
            ->toBase();
    }

    /**
     * The driver has the vehicle now: whatever the drivers before them that day
     * left on it moves onto their trip. Done by itself when they first work on
     * their trip, so the office does not have to press "Hand over".
     *
     * @return array<string, float> poultry type => taken over
     */
    public function takeOverEarlierShifts(Trip $trip, ?User $by = null): array
    {
        if ($trip->shift <= 1 || $trip->isEnded()) {
            return [];
        }

        return DB::transaction(function () use ($trip, $by): array {
            // Two taps at once must not take the same birds over twice.
            Trip::query()->where('trip_date', $trip->trip_date)->where('vehicle_id', $trip->vehicle_id)->lockForUpdate()->get();
            $taken = [];

            foreach ($this->leftByEarlierShifts($trip) as $row) {
                $type = $row['poultry_type'];

                if ($movement = $this->handOver($row['trip'], $trip, $type, $by)) {
                    $taken[$type->value] = round(($taken[$type->value] ?? 0) + (float) $movement->quantity, 2);
                }
            }

            if ($taken !== []) {
                $trip->loadMissing('driver', 'vehicle');
                $stock = collect($taken)->map(fn (float $q, string $type) => PoultryType::from($type)->format($q).' '.PoultryType::from($type)->label())->implode(', ');
                Activity::log('trip.taken_over', "{$trip->driver->name} took over {$trip->vehicle->plate_number} with {$stock}", $trip, ['stock' => $taken], $by);
            }

            return $taken;
        });
    }

    /**
     * Clears what a trip still shows on its vehicle for one type:
     *   positive balance + "return"   -> it came back to the warehouse
     *   positive balance + "loss"     -> it is gone (weight loss, dead birds)
     *   positive balance + "handover" -> it stayed on the vehicle for the next driver
     *   negative balance              -> more was delivered than collected, so it came from the warehouse
     */
    public function settleTrip(Trip $trip, PoultryType $type, string $action, ?User $by = null, ?string $note = null): ?StockMovement
    {
        $balance = $this->tripBalance($trip, $type);

        if (abs($balance) < 0.01) {
            return null;
        }

        if ($balance > 0 && $action === 'handover') {
            $next = $trip->nextShift();

            if ($next === null) {
                throw new BusinessRuleException(__('No other driver takes this vehicle after :name today.', ['name' => $trip->loadMissing('driver')->driver->name]));
            }

            return $this->handOver($trip, $next, $type, $by);
        }

        if ($balance < 0) {
            return StockMovement::create([
                'movement_date' => today()->toDateString(),
                'poultry_type' => $type,
                'type' => StockMovementType::Loaded,
                'quantity' => abs($balance),
                'warehouse_change' => $balance,
                'vehicle_change' => -$balance,
                'trip_id' => $trip->id,
                'reason' => $note ?? 'Delivered from warehouse stock',
                'created_by' => $by?->id,
            ]);
        }

        return $action === 'loss'
            ? $this->loss($type, $balance, $note ?: 'Not returned by driver (weight loss or missing)', $trip, $by)
            : $this->returnToWarehouse($type, $balance, $trip, $by, $note);
    }

    private function assertPositive(float $quantity): void
    {
        if ($quantity <= 0) {
            throw new BusinessRuleException(__('Enter a quantity greater than zero.'));
        }
    }
}
