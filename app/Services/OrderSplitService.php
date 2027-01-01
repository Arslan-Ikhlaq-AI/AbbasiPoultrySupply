<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Models\OrderCover;
use App\Models\OrderItem;
use App\Models\Trip;
use App\Models\User;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use Illuminate\Support\Facades\DB;

/**
 * One customer's order brought by more than one vehicle: 8 maund as 6 with one
 * driver and 2 with another. Each part is an order of its own with its own
 * driver, delivery, bill and loss; they stay linked (orders.split_from_id).
 */
class OrderSplitService
{
    public function __construct(
        private readonly OrderService $orders,
        private readonly OrderCoverService $covers,
        private readonly TripTransferService $transfers,
        private readonly TripRouteService $routes,
        private readonly WebhookDispatcher $webhooks,
    ) {}

    /**
     * Take a part off an order that is not delivered yet, and give it to another
     * trip (null = nobody yet). Do it again on the same order for a third vehicle.
     *
     * @param  array<int, float>  $quantities  order item id => kg / pieces that go to the new part
     * @return Order the new part
     */
    public function split(Order $order, array $quantities, ?Trip $trip = null, ?User $by = null): Order
    {
        if (! $order->status->isOpen()) {
            throw new BusinessRuleException(__('This order is already :status and cannot be split.', ['status' => strtolower(__($order->status->label()))]));
        }

        if ($trip !== null && $trip->id === $order->trip_id) {
            throw new BusinessRuleException(__('Choose another driver for the second part.'));
        }

        $order->load('customer', 'items');
        $quantities = array_filter(array_map(fn ($q) => round((float) $q, 2), $quantities), fn (float $q) => $q !== 0.0);
        $moving = $order->items->filter(fn (OrderItem $i) => isset($quantities[$i->id]));

        if ($moving->isEmpty()) {
            throw new BusinessRuleException(__('Type how much goes to the other driver.'));
        }

        foreach ($moving as $item) {
            if ($quantities[$item->id] < 0 || $quantities[$item->id] > (float) $item->quantity + 0.02) {
                throw new BusinessRuleException(__('The order has only :quantity of :type.', ['quantity' => $item->describe($item->quantity), 'type' => __($item->poultry_type->label())]));
            }
        }

        $stays = $order->items->sum(fn (OrderItem $i) => max(0, (float) $i->quantity - ($quantities[$i->id] ?? 0)));

        if ($stays <= 0.02) {
            throw new BusinessRuleException(__('That is the whole order. Give the order to the other driver instead.'));
        }

        $part = DB::transaction(function () use ($order, $quantities, $moving, $trip, $by): Order {
            $worth = fn (OrderItem $i, float $quantity): float => $quantity * max($i->netRate(), 0.0001);
            $share = $moving->sum(fn (OrderItem $i) => $worth($i, $quantities[$i->id]))
                / $order->items->sum(fn (OrderItem $i) => $worth($i, (float) $i->quantity));

            $part = $this->newPart($order, $order->status === OrderStatus::NeedsConfirmation ? OrderStatus::NeedsConfirmation : OrderStatus::Pending, $by);

            // A bill typed by hand is for the whole order: each part gets its share.
            if ($order->manual_amount !== null) {
                $part->update(['manual_amount' => round((float) $order->manual_amount * $share, 2)]);
                $order->update(['manual_amount' => round((float) $order->manual_amount - (float) $part->manual_amount, 2)]);
            }

            foreach ($moving as $item) {
                $this->copyItem($part, $item, $quantities[$item->id]);
                $left = round((float) $item->quantity - $quantities[$item->id], 2);
                $left > 0.02 ? $item->update(['quantity' => $left]) : $item->delete();
            }

            // Less to deliver here, so less (or nothing) has to come from another vehicle.
            $this->transfers->cancelFor($order);

            if ($trip !== null) {
                $this->orders->assign([$part->load('items')], $trip, $by);
            }

            return $part;
        });

        $order->load('items');
        $part->refresh()->load('customer', 'items', 'trip.driver', 'trip.vehicle');

        Activity::log(
            'order.split',
            "Split order {$order->number()} for {$order->customer->name}: {$this->describe($part)} goes as {$part->number()}".($part->trip ? " with {$part->trip->driver->name}" : ''),
            $order,
            ['part_id' => $part->id],
            $by,
        );
        $this->webhooks->dispatch(WebhookEvent::OrderCreated, ['order' => (new OrderResource($part))->resolve()]);

        return $part;
    }

    /** Put a part that is not delivered yet back into the first open part of its order. */
    public function join(Order $part, ?User $by = null): Order
    {
        $root = $part->rootId();
        $target = Order::query()
            ->where(fn ($q) => $q->where('id', $root)->orWhere('split_from_id', $root))
            ->whereKeyNot($part->id)
            ->whereIn('status', OrderStatus::open())
            ->orderBy('id')
            ->first();

        if (! $part->status->isOpen() || $target === null) {
            throw new BusinessRuleException(__('The parts can only be put together while both are not delivered yet.'));
        }

        // The order keeps its first number.
        [$target, $part] = $part->id < $target->id ? [$part, $target] : [$target, $part];

        DB::transaction(function () use ($target, $part): void {
            $target->load('items');

            foreach ($part->items as $item) {
                $line = $target->items->firstWhere('poultry_type', $item->poultry_type);
                $line !== null
                    ? $line->update(['quantity' => round((float) $line->quantity + (float) $item->quantity, 2)])
                    : $this->copyItem($target, $item, (float) $item->quantity);
            }

            if ($target->manual_amount !== null && $part->manual_amount !== null) {
                $target->update(['manual_amount' => round((float) $target->manual_amount + (float) $part->manual_amount, 2)]);
            } elseif ($target->manual_amount !== null || $part->manual_amount !== null) {
                // Only one of them had a price typed by hand: it does not fit the whole order.
                $target->update(['manual_amount' => null]);
            }

            OrderCover::query()->where('to_order_id', $part->id)->update(['to_order_id' => $target->id]);
            $this->transfers->cancelFor($part);
            $trip = $part->trip;
            $part->delete();
            $this->routes->renumber($trip);
        });

        $target->refresh()->load('customer', 'items');
        Activity::log('order.joined', "Put order {$part->number()} back into {$target->number()} for {$target->customer->name}", $target, user: $by);

        return $target;
    }

    /**
     * A delivery was short and nobody brings the rest yet: send it with another
     * driver (null = nobody yet).
     */
    public function sendRest(Order $order, ?Trip $trip = null, ?User $by = null): Order
    {
        $order->load('customer', 'items');
        $rest = $this->covers->rest($order);

        if ($rest === []) {
            throw new BusinessRuleException(__('Nothing is missing on this order.'));
        }

        $part = DB::transaction(function () use ($order, $rest, $trip, $by): Order {
            $part = $this->newPart($order, OrderStatus::Pending, $by);

            foreach ($order->items->whereIn('id', array_keys($rest)) as $item) {
                $this->covers->add($order, $item, $part, $rest[$item->id]);
            }

            if ($trip !== null) {
                $this->orders->assign([$part->load('items')], $trip, $by);
            }

            return $part;
        });

        $part->refresh()->load('customer', 'items', 'trip.driver', 'trip.vehicle');

        Activity::log(
            'order.rest_sent',
            "The rest of order {$order->number()} for {$order->customer->name} ({$this->describe($part)}) goes as {$part->number()}".($part->trip ? " with {$part->trip->driver->name}" : ''),
            $order,
            ['part_id' => $part->id],
            $by,
        );
        $this->webhooks->dispatch(WebhookEvent::OrderCreated, ['order' => (new OrderResource($part))->resolve()]);

        return $part;
    }

    private function newPart(Order $order, OrderStatus $status, ?User $by): Order
    {
        return Order::create([
            'customer_id' => $order->customer_id,
            'delivery_date' => $order->delivery_date,
            'status' => $status,
            'source' => $order->source,
            'note' => $order->note,
            'split_from_id' => $order->rootId(),
            'created_by' => $by?->id,
        ]);
    }

    private function copyItem(Order $to, OrderItem $item, float $quantity): void
    {
        $to->items()->create([
            'poultry_type' => $item->poultry_type,
            'quantity' => $quantity,
            'kg_per_maund' => $item->kg_per_maund,
            'rate' => $item->rate,
            'discount' => $item->discount,
        ]);
    }

    private function describe(Order $order): string
    {
        return $order->items->map(fn (OrderItem $i) => $i->describe($i->quantity).' '.$i->poultry_type->label())->implode(', ');
    }
}
