<?php

namespace App\Services;

use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * What is on a driver's vehicle right now, and how it got there.
 *
 * Nothing is stored for this: it is added up from the trip's stock movements
 * (collected from vendors, loaded from the warehouse, delivered, returned...),
 * so a corrected delivery or collection corrects these figures too.
 *
 * When drivers share the vehicle in shifts, what the drivers before this one
 * left on it counts as "taken over" straight away, before it is moved onto this
 * trip (see StockService::takeOverEarlierShifts).
 */
class VehicleStockService
{
    public function __construct(private readonly StockService $stock) {}

    /**
     * @param  Collection<int, PurchasePlanItem>  $pickups  the pickups on the driver's list
     * @param  Collection<int, Order>  $orders  the deliveries on the driver's list, with items
     * @return array{types: list<array<string, mixed>>, steps: list<array<string, mixed>>}
     */
    public function forTrip(Trip $trip, Collection $pickups, Collection $orders): array
    {
        $movements = StockMovement::query()
            ->with('orderItem.order.customer')
            ->where('trip_id', $trip->id)
            ->where('vehicle_change', '!=', 0)
            ->orderBy('id')
            ->get();

        // Not moved onto this trip yet: the vehicle is not shared before its delivery day.
        $waiting = $trip->trip_date <= today()->toDateString()
            ? $this->stock->leftByEarlierShifts($trip)
            : collect();

        return [
            'types' => array_map(
                fn (PoultryType $type) => $this->totals($type, $movements, $waiting, $pickups, $orders),
                PoultryType::cases(),
            ),
            'steps' => [...$this->waitingSteps($waiting), ...$this->steps($movements, $waiting)],
        ];
    }

    /**
     * One type from start to now. Everything that came on, minus everything
     * that went off, is "on_vehicle". It is negative when the driver delivered
     * more than was recorded as collected or loaded.
     *
     * @param  Collection<int, StockMovement>  $movements
     * @param  Collection<int, array{trip: Trip, poultry_type: PoultryType, quantity: float}>  $waiting
     * @param  Collection<int, PurchasePlanItem>  $pickups
     * @param  Collection<int, Order>  $orders
     * @return array<string, mixed>
     */
    private function totals(PoultryType $type, Collection $movements, Collection $waiting, Collection $pickups, Collection $orders): array
    {
        $mine = $movements->where('poultry_type', $type);
        $fromLastDriver = round((float) $waiting->where('poultry_type', $type)->sum('quantity'), 2);
        $sum = fn (string $kind): float => round(abs(
            (float) $mine->filter(fn (StockMovement $m) => $this->kind($m) === $kind)->sum(fn (StockMovement $m) => (float) $m->vehicle_change),
        ), 2);

        // Customers can get another weight for a maund, so what went to them is
        // weighed order by order.
        $weigh = fn (string $kind): float => round(
            $mine->filter(fn (StockMovement $m) => $this->kind($m) === $kind)->sum(fn (StockMovement $m) => $this->weight($m)),
            2);
        $deliveredWeight = $weigh('delivered');
        $lostWeight = $weigh('loss');

        $toDeliver = $orders
            ->filter(fn (Order $order) => $order->status->isOpen())
            ->flatMap(fn (Order $order) => $order->items)
            ->where('poultry_type', $type);

        return [
            'poultry_type' => $type->value,
            'unit' => $type->baseUnit()->value,
            // Came onto the vehicle.
            'collected' => $sum('collected'),
            // The kg between the 40 a maund was collected as and what customers get for it (broiler:
            // 2 kg a maund by the standard, more or less for a customer with another weight).
            // It is not stock: the maund count stays. Shown so the kg add up.
            'standard_loss' => round(
                $type->standardLoss($sum('collected') + $sum('loaded'))
                + $type->deliveryWeight($sum('delivered')) - $deliveredWeight
                + $type->deliveryWeight($sum('loss')) - $lostWeight,
                2),
            'loaded' => $sum('loaded'),
            'taken_over' => round($sum('taken_over') + $fromLastDriver, 2),
            // Went off the vehicle.
            'delivered' => $sum('delivered'),
            // The same on the customers' scales.
            'delivered_weight' => $deliveredWeight,
            'returned' => $sum('returned'),
            // Taken on guarantee, not sold, given back to the vendor.
            'vendor_return' => $sum('vendor_return'),
            'lost' => $sum('loss'),
            // "lost" on the customer's scale: 0.211 maund of broiler that was not there is 8 kg.
            'lost_weight' => $lostWeight,
            'handed_over' => $sum('handed_over'),
            'on_vehicle' => round((float) $mine->sum(fn (StockMovement $m) => (float) $m->vehicle_change) + $fromLastDriver, 2),
            // Still ahead of the driver.
            'to_collect' => round((float) $pickups
                ->where('poultry_type', $type)
                ->where('status', PickupStatus::Pending)
                ->sum(fn (PurchasePlanItem $p) => (float) $p->quantity), 2),
            'to_deliver' => round((float) $toDeliver->sum(fn (OrderItem $item) => (float) $item->quantity), 2),
            'to_deliver_weight' => round((float) $toDeliver->sum(fn (OrderItem $item) => (float) $item->weightOf($item->quantity)), 2),
        ];
    }

    /**
     * Everything that happened, first to last, each with what was left on the
     * vehicle after it. An order with several types is one step.
     *
     * @param  Collection<int, StockMovement>  $movements
     * @param  Collection<int, array{trip: Trip, poultry_type: PoultryType, quantity: float}>  $waiting  counted before the first one
     * @return list<array<string, mixed>>
     */
    private function steps(Collection $movements, Collection $waiting): array
    {
        $types = $this->typesIn($movements, $waiting);
        $left = array_fill_keys(PoultryType::values(), 0.0);

        foreach ($waiting as $row) {
            $left[$row['poultry_type']->value] += $row['quantity'];
        }

        $steps = [];

        // A weight loss found at a delivery is its own step, after that delivery.
        $groups = $movements->groupBy(fn (StockMovement $m) => $m->orderItem !== null && $m->type === StockMovementType::Delivered
            ? "order-{$m->orderItem->order_id}"
            : "movement-{$m->id}");

        foreach ($groups as $key => $group) {
            /** @var StockMovement $first */
            $first = $group->first();
            $kind = $this->kind($first);

            foreach ($group as $movement) {
                $left[$movement->poultry_type->value] += (float) $movement->vehicle_change;
            }

            $steps[] = [
                'id' => (string) $key,
                'kind' => $kind,
                // The customer, the vendor, the other driver, or the note that was typed with it.
                'name' => match ($kind) {
                    'delivered' => $first->orderItem->order->customer->name ?? $first->reason,
                    // Written by StockService::handOver: "Taken over from Bilal Ahmed".
                    'taken_over' => $first->reason === null ? null : Str::after($first->reason, 'Taken over from '),
                    'handed_over' => $first->reason === null ? null : Str::after($first->reason, 'Handed to '),
                    default => $first->reason,
                },
                'order_id' => $first->orderItem?->order_id,
                'at' => $first->created_at?->toIso8601String(),
                'changes' => $group->map(fn (StockMovement $m) => [
                    'poultry_type' => $m->poultry_type->value,
                    'quantity' => (float) $m->vehicle_change,
                    // On the customer's scale (always above zero).
                    'weight' => $this->weight($m),
                ])->values()->all(),
                'left' => array_map(fn (PoultryType $type) => [
                    'poultry_type' => $type->value,
                    'quantity' => round($left[$type->value], 2),
                ], $types),
            ];
        }

        return $steps;
    }

    /**
     * What each driver before this one left on the vehicle, as if it had been
     * handed over already: one step per driver.
     *
     * @param  Collection<int, array{trip: Trip, poultry_type: PoultryType, quantity: float}>  $waiting
     * @return list<array<string, mixed>>
     */
    private function waitingSteps(Collection $waiting): array
    {
        $types = $this->typesIn(new Collection, $waiting);
        $left = array_fill_keys(PoultryType::values(), 0.0);
        $steps = [];

        foreach ($waiting->groupBy(fn (array $row) => $row['trip']->id) as $tripId => $rows) {
            foreach ($rows as $row) {
                $left[$row['poultry_type']->value] += $row['quantity'];
            }

            $steps[] = [
                'id' => "from-trip-{$tripId}",
                'kind' => 'taken_over',
                'name' => $rows->first()['trip']->driver->name,
                'order_id' => null,
                'at' => null,
                'changes' => $rows->map(fn (array $row) => [
                    'poultry_type' => $row['poultry_type']->value,
                    'quantity' => $row['quantity'],
                ])->values()->all(),
                'left' => array_map(fn (PoultryType $type) => [
                    'poultry_type' => $type->value,
                    'quantity' => round($left[$type->value], 2),
                ], $types),
            ];
        }

        return $steps;
    }

    /**
     * The types that were ever on the vehicle, in the usual order.
     *
     * @param  Collection<int, StockMovement>  $movements
     * @param  Collection<int, array{trip: Trip, poultry_type: PoultryType, quantity: float}>  $waiting
     * @return list<PoultryType>
     */
    private function typesIn(Collection $movements, Collection $waiting): array
    {
        return array_values(array_filter(
            PoultryType::cases(),
            fn (PoultryType $type) => $movements->contains('poultry_type', $type) || $waiting->contains('poultry_type', $type),
        ));
    }

    /** What moved, on the scale after the road: at the customer's own kg per maund when it was for an order. */
    private function weight(StockMovement $movement): float
    {
        $quantity = abs((float) $movement->vehicle_change);

        return (float) ($movement->orderItem?->weightOf($quantity) ?? $movement->poultry_type->deliveryWeight($quantity));
    }

    /** The movement type, with a handover told apart by the side this trip was on. */
    private function kind(StockMovement $movement): string
    {
        if ($movement->type === StockMovementType::Handover) {
            return (float) $movement->vehicle_change > 0 ? 'taken_over' : 'handed_over';
        }

        return $movement->type->value;
    }
}
