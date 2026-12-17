<?php

namespace App\Services;

use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use Illuminate\Support\Collection;

/**
 * What is on a driver's vehicle right now, and how it got there.
 *
 * Nothing is stored for this: it is added up from the trip's stock movements
 * (collected from vendors, loaded from the warehouse, delivered, returned...),
 * so a corrected delivery or collection corrects these figures too.
 */
class VehicleStockService
{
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

        return [
            'types' => array_map(
                fn (PoultryType $type) => $this->totals($type, $movements, $pickups, $orders),
                PoultryType::cases(),
            ),
            'steps' => $this->steps($movements),
        ];
    }

    /**
     * One type from start to now. Everything that came on, minus everything
     * that went off, is "on_vehicle". It is negative when the driver delivered
     * more than was recorded as collected or loaded.
     *
     * @param  Collection<int, StockMovement>  $movements
     * @param  Collection<int, PurchasePlanItem>  $pickups
     * @param  Collection<int, Order>  $orders
     * @return array<string, mixed>
     */
    private function totals(PoultryType $type, Collection $movements, Collection $pickups, Collection $orders): array
    {
        $mine = $movements->where('poultry_type', $type);
        $sum = fn (string $kind): float => round(abs(
            (float) $mine->filter(fn (StockMovement $m) => $this->kind($m) === $kind)->sum(fn (StockMovement $m) => (float) $m->vehicle_change),
        ), 2);

        return [
            'poultry_type' => $type->value,
            'unit' => $type->baseUnit()->value,
            // Came onto the vehicle.
            'collected' => $sum('collected'),
            'loaded' => $sum('loaded'),
            'taken_over' => $sum('taken_over'),
            // Went off the vehicle.
            'delivered' => $sum('delivered'),
            'returned' => $sum('returned'),
            'lost' => $sum('loss'),
            'handed_over' => $sum('handed_over'),
            'on_vehicle' => round((float) $mine->sum(fn (StockMovement $m) => (float) $m->vehicle_change), 2),
            // Still ahead of the driver.
            'to_collect' => round((float) $pickups
                ->where('poultry_type', $type)
                ->where('status', PickupStatus::Pending)
                ->sum(fn (PurchasePlanItem $p) => (float) $p->quantity), 2),
            'to_deliver' => round((float) $orders
                ->filter(fn (Order $order) => $order->status->isOpen())
                ->flatMap(fn (Order $order) => $order->items)
                ->where('poultry_type', $type)
                ->sum(fn ($item) => (float) $item->quantity), 2),
        ];
    }

    /**
     * Everything that happened, first to last, each with what was left on the
     * vehicle after it. An order with several types is one step.
     *
     * @param  Collection<int, StockMovement>  $movements
     * @return list<array<string, mixed>>
     */
    private function steps(Collection $movements): array
    {
        $types = array_values(array_filter(
            PoultryType::cases(),
            fn (PoultryType $type) => $movements->contains('poultry_type', $type),
        ));
        $left = array_fill_keys(PoultryType::values(), 0.0);
        $steps = [];

        $groups = $movements->groupBy(fn (StockMovement $m) => $m->orderItem !== null ? "order-{$m->orderItem->order_id}" : "movement-{$m->id}");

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
                // The customer, the vendor, or the note that was typed with it.
                'name' => match ($kind) {
                    'delivered' => $first->orderItem->order->customer->name ?? $first->reason,
                    'taken_over', 'handed_over' => null,
                    default => $first->reason,
                },
                'order_id' => $first->orderItem?->order_id,
                'at' => $first->created_at?->toIso8601String(),
                'changes' => $group->map(fn (StockMovement $m) => [
                    'poultry_type' => $m->poultry_type->value,
                    'quantity' => (float) $m->vehicle_change,
                ])->values()->all(),
                'left' => array_map(fn (PoultryType $type) => [
                    'poultry_type' => $type->value,
                    'quantity' => round($left[$type->value], 2),
                ], $types),
            ];
        }

        return $steps;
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
