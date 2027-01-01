<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Models\Order;
use App\Models\OrderCover;
use App\Models\OrderItem;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Support\Collection;

/**
 * One driver comes short at a customer and another driver gives the rest.
 *
 * The first driver was to give 8 maund and had 7: the maund that was missing is
 * the weight loss of their trip. When the same order has another part that is
 * still on the road, that part grows by the missing maund. The second driver
 * then gives a maund more than was theirs, and comes a maund short later on. That
 * is not their loss: they gave it for the first driver. Stock needs no
 * correction for this (the extra maund is delivered from the second vehicle, so
 * only their own loss is left over); this class keeps who gave what for whom, so
 * that the app and the reports can say it.
 */
class OrderCoverService
{
    /** A few grams of rounding between maund and kg are not a shortage. */
    private const ROUNDING = 0.02;

    public function __construct(private readonly StockService $stock) {}

    /**
     * After a delivery: what the vehicle did not have goes to another part of the
     * same order that is still open. Nothing happens when the vehicle still has
     * stock (the customer took less), or when there is no other open part.
     *
     * @param  list<int>  $emptied  order item ids of which the driver said the vehicle had no more
     * @param  bool  $moveBill  the bill typed by hand was for the whole part: its share moves along
     * @return bool whether something was passed on
     */
    public function passOn(Order $order, array $emptied, bool $moveBill, ?User $by = null): bool
    {
        if ($order->trip === null) {
            return false;
        }

        $target = $this->openPart($order);

        if ($target === null) {
            return false;
        }

        $emptyTypes = $order->items->whereIn('id', $emptied)->pluck('poultry_type')->all();
        $worth = $order->items->sum(fn (OrderItem $i) => (float) $i->quantity * $i->netRate());
        $bill = $moveBill && $order->manual_amount !== null ? (float) $order->manual_amount : null;
        $passed = false;

        foreach ($order->items as $item) {
            $missing = round((float) $item->quantity - (float) $item->delivered_quantity, 2);
            $empty = in_array($item->poultry_type, $emptyTypes, true)
                || $this->stock->tripBalance($order->trip, $item->poultry_type) <= self::ROUNDING;

            if ($missing <= self::ROUNDING || ! $empty) {
                continue;
            }

            $share = $bill !== null && $worth > 0 ? round($bill * $missing * $item->netRate() / $worth, 2) : 0.0;
            $this->add($order, $item, $target, $missing, $share);
            $passed = true;

            Activity::log(
                'order.covered',
                "{$item->describe($missing)} of {$item->poultry_type->label()} that order {$order->number()} was short for {$order->customer->name} goes with order {$target->number()}",
                $order,
                ['to_order_id' => $target->id, 'quantity' => $missing],
                $by,
            );
        }

        return $passed;
    }

    /** $missing of a line of $order is given with $target. */
    public function add(Order $order, OrderItem $item, Order $target, float $missing, float $bill = 0): void
    {
        $line = $target->items()->where('poultry_type', $item->poultry_type)->first();
        $before = $this->worth($target);

        if ($line instanceof OrderItem) {
            $line->update(['quantity' => round((float) $line->quantity + $missing, 2)]);
        } else {
            $target->items()->create([
                'poultry_type' => $item->poultry_type,
                'quantity' => $missing,
                'kg_per_maund' => $item->kg_per_maund,
                'rate' => $item->rate,
                'discount' => $item->discount,
            ]);
        }

        $target->load('items');
        $added = 0.0;

        if ($target->manual_amount !== null) {
            $added = $bill > 0 ? $bill : ($before > 0 ? round((float) $target->manual_amount * ($this->worth($target) - $before) / $before, 2) : 0.0);
            $target->update(['manual_amount' => round((float) $target->manual_amount + $added, 2)]);
        }

        if ($bill > 0) {
            $order->manual_amount = round(max(0, (float) $order->manual_amount - $bill), 2);
            $order->save();
        }

        OrderCover::create([
            'from_order_id' => $order->id,
            'to_order_id' => $target->id,
            'poultry_type' => $item->poultry_type,
            'quantity' => $missing,
            'bill_from' => $bill,
            'bill_to' => $added,
        ]);
    }

    /**
     * The delivery that was short is corrected: what other drivers were still to
     * give for it comes off again. What was given already stays.
     */
    public function takeBack(Order $order): void
    {
        foreach (OrderCover::query()->with('to.items')->where('from_order_id', $order->id)->get() as $cover) {
            $target = $cover->to;

            if (! $target->status->isOpen()) {
                continue;
            }

            $line = $target->items->firstWhere('poultry_type', $cover->poultry_type);

            if ($line !== null) {
                $left = round((float) $line->quantity - (float) $cover->quantity, 2);
                $left > self::ROUNDING ? $line->update(['quantity' => $left]) : $line->delete();
            }

            if ((float) $cover->bill_from > 0 && $order->manual_amount !== null) {
                $order->update(['manual_amount' => round((float) $order->manual_amount + (float) $cover->bill_from, 2)]);
            }

            if ($target->manual_amount !== null) {
                $target->update(['manual_amount' => round(max(0, (float) $target->manual_amount - (float) $cover->bill_to), 2)]);
            }

            $cover->delete();

            // It was only there for this.
            if (! $target->items()->exists()) {
                $target->update(['status' => OrderStatus::Cancelled, 'trip_id' => null, 'stop_number' => null, 'sent_at' => null]);
            }
        }
    }

    /** The covering order was changed to $quantity: no more than that can be for other drivers. */
    public function limit(Order $order, PoultryType $type, float $quantity): void
    {
        foreach (OrderCover::query()->where('to_order_id', $order->id)->where('poultry_type', $type)->orderBy('id')->get() as $cover) {
            $keeps = round(min((float) $cover->quantity, max(0, $quantity)), 2);
            $quantity -= $keeps;
            $keeps > self::ROUNDING ? $cover->update(['quantity' => $keeps]) : $cover->delete();
        }
    }

    /**
     * What a delivered order is still short of: nobody gave it, and nobody is going to.
     *
     * @return array<int, float> order item id => kg / pieces
     */
    public function rest(Order $order): array
    {
        $this->describe([$order]);

        return collect($order->split['rest'] ?? [])->mapWithKeys(fn (array $r) => [$r['item_id'] => $r['quantity']])->all();
    }

    /**
     * What customers ordered, without counting a shortage twice: it is in the
     * order that was short and in the one that makes up for it.
     *
     * @param  iterable<Order>  $orders  with items
     * @return array<string, float> poultry type => kg / pieces
     */
    public function ordered(iterable $orders): array
    {
        $orders = collect($orders);
        $covers = OrderCover::query()->whereIn('to_order_id', $orders->map(fn (Order $o) => $o->id))->get();

        return $orders->flatMap(fn (Order $o) => $o->items)
            ->groupBy(fn (OrderItem $i) => $i->poultry_type->value)
            ->map(fn (Collection $items, string $type) => round(
                (float) $items->sum(fn (OrderItem $i) => (float) $i->quantity)
                - (float) $covers->filter(fn (OrderCover $c) => $c->poultry_type->value === $type)->sum(fn (OrderCover $c) => (float) $c->quantity), 2))
            ->filter(fn (float $quantity) => $quantity > 0)
            ->all();
    }

    /**
     * Put on each order (as "split") how it is divided, who makes up for whom, and
     * what is still missing. A handful of queries for any number of orders.
     *
     * @param  iterable<Order>  $orders  with items
     */
    public function describe(iterable $orders): void
    {
        $orders = collect($orders);

        if ($orders->isEmpty()) {
            return;
        }

        $roots = $orders->map(fn (Order $o) => $o->rootId())->unique()->values();
        $family = Order::query()
            ->with('items', 'trip.driver', 'trip.vehicle')
            ->where(fn ($q) => $q->whereIn('id', $roots)->orWhereIn('split_from_id', $roots))
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderBy('id')
            ->get()
            ->groupBy(fn (Order $o) => $o->rootId());

        $all = $family->flatten(1)->keyBy('id');
        $covers = OrderCover::query()
            ->whereIn('from_order_id', $all->keys())
            ->orWhereIn('to_order_id', $all->keys())
            ->orderBy('id')
            ->get();

        foreach ($orders as $order) {
            $order->split = $this->splitOf($order, $family->get($order->rootId()) ?? collect(), $all, $covers);
        }
    }

    /**
     * @param  Collection<int, Order>  $parts
     * @param  Collection<int, Order>  $all
     * @param  Collection<int, OrderCover>  $covers
     * @return array<string, mixed>|null
     */
    private function splitOf(Order $order, Collection $parts, Collection $all, Collection $covers): ?array
    {
        $row = fn (OrderCover $cover, ?Order $other): array => [
            'order_id' => $other?->id,
            'number' => $other?->number(),
            'driver' => $other?->trip?->driver->name,
            'plate_number' => $other?->trip?->vehicle->plate_number,
            'poultry_type' => $cover->poultry_type->value,
            'quantity' => (float) $cover->quantity,
            // Null until the covering order is delivered.
            'given' => ($to = $all->get($cover->to_order_id)) !== null && ! $to->status->isOpen() ? $this->given($cover, $to, $covers) : null,
        ];

        $gives = $covers->where('to_order_id', $order->id)->map(fn (OrderCover $c) => $row($c, $all->get($c->from_order_id)))->values()->all();
        // A covering order that was cancelled or failed does not count: the rest is open again.
        $taken = $covers->where('from_order_id', $order->id)
            ->filter(fn (OrderCover $c) => ($to = $all->get($c->to_order_id)) !== null && $to->status !== OrderStatus::Failed);
        $covered = $taken->map(fn (OrderCover $c) => $row($c, $all->get($c->to_order_id)))->values()->all();

        $rest = [];

        if ($order->status->isDelivered()) {
            $coveredLeft = $taken->groupBy(fn (OrderCover $c) => $c->poultry_type->value)
                ->map(fn (Collection $group) => (float) $group->sum(fn (OrderCover $c) => (float) $c->quantity))
                ->all();

            foreach ($order->items as $item) {
                $type = $item->poultry_type->value;
                $missing = (float) $item->quantity - (float) $item->delivered_quantity;
                $used = min(max(0, $missing), $coveredLeft[$type] ?? 0);
                $coveredLeft[$type] = ($coveredLeft[$type] ?? 0) - $used;
                $missing = round($missing - $used, 2);

                if ($missing > self::ROUNDING) {
                    $rest[] = ['item_id' => $item->id, 'poultry_type' => $type, 'quantity' => $missing];
                }
            }
        }

        if ($parts->count() < 2 && $gives === [] && $covered === [] && $rest === []) {
            return null;
        }

        return [
            'part' => (int) $parts->search(fn (Order $o) => $o->id === $order->id) + 1,
            'parts' => max(1, $parts->count()),
            'others' => $parts->where('id', '!=', $order->id)->map(fn (Order $o) => [
                'order_id' => $o->id,
                'number' => $o->number(),
                'status' => $o->status->value,
                'driver' => $o->trip?->driver->name,
                'plate_number' => $o->trip?->vehicle->plate_number,
                'items' => $o->items->map(fn (OrderItem $i) => [
                    'poultry_type' => $i->poultry_type->value,
                    'quantity' => (float) ($o->status->isDelivered() ? $i->delivered_quantity : $i->quantity),
                ])->values()->all(),
            ])->values()->all(),
            // In this order's quantity, because another driver was short.
            'gives' => $gives,
            // Short here, made up by another driver.
            'covered' => $covered,
            // Short here, and nobody brings it.
            'rest' => $rest,
        ];
    }

    /**
     * How much of a cover was really handed over. The driver's own part comes first;
     * only what they gave above it was for the other driver.
     *
     * @param  Collection<int, OrderCover>  $covers
     */
    private function given(OrderCover $cover, Order $to, Collection $covers): float
    {
        if (! $to->status->isDelivered()) {
            return 0.0;
        }

        $lines = $to->items->where('poultry_type', $cover->poultry_type);
        $mine = $covers->where('to_order_id', $to->id)->where('poultry_type', $cover->poultry_type)->sortBy('id');
        $own = (float) $lines->sum(fn (OrderItem $i) => (float) $i->quantity) - (float) $mine->sum(fn (OrderCover $c) => (float) $c->quantity);
        $left = max(0, (float) $lines->sum(fn (OrderItem $i) => (float) $i->delivered_quantity) - max(0, $own));

        foreach ($mine as $other) {
            $part = min($left, (float) $other->quantity);

            if ($other->is($cover)) {
                return round($part, 2);
            }

            $left -= $part;
        }

        return 0.0;
    }

    /** Another part of the same order that is still to be delivered; one with a driver first. */
    private function openPart(Order $order): ?Order
    {
        return Order::query()
            ->with('items')
            ->where(fn ($q) => $q->where('id', $order->rootId())->orWhere('split_from_id', $order->rootId()))
            ->whereKeyNot($order->id)
            ->whereIn('status', OrderStatus::open())
            // The same vehicle has no more either.
            ->where(fn ($q) => $q->whereNull('trip_id')->orWhere('trip_id', '!=', $order->trip_id))
            ->orderByRaw('trip_id IS NULL')
            ->orderBy('id')
            ->first();
    }

    private function worth(Order $order): float
    {
        $worth = (float) $order->items->sum(fn (OrderItem $i) => (float) $i->quantity * $i->netRate());

        return $worth > 0 ? $worth : (float) $order->items->sum(fn (OrderItem $i) => (float) $i->quantity);
    }
}
