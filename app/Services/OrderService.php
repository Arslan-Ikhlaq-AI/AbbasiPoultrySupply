<?php

namespace App\Services;

use App\Enums\ClearanceStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Enums\PoultryType;
use App\Enums\TripStatus;
use App\Enums\Unit;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\OrderResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderCover;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\User;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Customer orders, from creation to delivery.
 *
 * Giving is sending: an order shows on the driver's phone as soon as it has a
 * driver, with no separate "send" step. Only an order that still needs
 * checking (from the website, or WhatsApp from an unknown number) waits until
 * a person confirms it.
 *
 * @phpstan-type ItemInput array{poultry_type: PoultryType, quantity: float, rate?: float|null, discount?: float|null, kg_per_maund?: float|null}
 */
class OrderService
{
    /** A weighed delivery this close to the ordered weight still counts as complete. */
    private const WEIGHT_TOLERANCE = 0.95;

    public function __construct(
        private readonly StockService $stock,
        private readonly PaymentService $payments,
        private readonly WebhookDispatcher $webhooks,
        private readonly TripRouteService $routes,
        private readonly OrderCoverService $covers,
        private readonly TripTransferService $transfers,
    ) {}

    /**
     * @param  list<ItemInput>  $items  quantities in kg / pieces
     * @param  Trip|null  $trip  sold by the driver on this trip: it is theirs at once
     * @param  string|null  $clientRef  the phone's own mark for the sale (see DriverSaleService)
     */
    public function create(
        Customer $customer,
        string $date,
        array $items,
        ?string $note = null,
        string $source = 'manual',
        ?User $by = null,
        OrderStatus $status = OrderStatus::Pending,
        ?Trip $trip = null,
        ?string $clientRef = null,
    ): Order {
        $this->assertItems($items);

        // An item that does not say its discount or its kg per maund gets the customer's usual one.
        $items = array_map(fn (array $item) => [
            ...$item,
            'discount' => $item['discount'] ?? $customer->discountFor($item['poultry_type']),
            'kg_per_maund' => $item['kg_per_maund'] ?? (float) $customer->broiler_kg_per_maund,
        ], $items);

        $order = DB::transaction(function () use ($customer, $date, $items, $note, $source, $by, $status, $trip, $clientRef) {
            $order = Order::create([
                'customer_id' => $customer->id,
                'delivery_date' => $date,
                'status' => $status,
                'source' => $source,
                'note' => $note,
                'created_by' => $by?->id,
                'trip_id' => $trip?->id,
                'sent_at' => $trip === null ? null : now(),
                'client_ref' => $clientRef,
            ]);

            $this->writeItems($order, $items);

            return $order;
        });

        $order->load('customer', 'items');

        $this->webhooks->dispatch(WebhookEvent::OrderCreated, ['order' => $this->payload($order)]);

        // The customer has a usual driver with a trip that day: the order is theirs at once.
        if ($this->giveToUsualDrivers($date, [$order], $by) > 0) {
            $order->refresh()->load('customer', 'items');
        }

        return $order;
    }

    /**
     * Orders without a driver go, by themselves, on the trip of the driver who
     * normally delivers to that customer, when that driver has a trip for the
     * day. Orders still waiting for the day's rate are left for the office.
     *
     * @param  iterable<Order>|null  $only  just these orders (null = every waiting order of the day)
     * @return int how many orders were given
     */
    public function giveToUsualDrivers(string $date, ?iterable $only = null, ?User $by = null): int
    {
        $orders = Order::query()
            ->with('customer')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->whereNull('trip_id')
            ->whereIn('status', [OrderStatus::Pending, OrderStatus::NeedsConfirmation])
            ->whereHas('customer', fn ($q) => $q->whereNotNull('usual_driver_id'))
            ->when($only !== null, fn ($q) => $q->whereKey(collect($only)->map(fn (Order $o) => $o->id)->all()))
            ->orderBy('id')
            ->get()
            ->reject(fn (Order $order) => $order->ratePending());

        if ($orders->isEmpty()) {
            return 0;
        }

        $trips = Trip::query()
            ->where('trip_date', $date)
            ->whereNull('ended_at')
            ->whereIn('driver_id', $orders->pluck('customer.usual_driver_id')->unique())
            ->orderBy('id')
            ->get()
            ->keyBy('driver_id');

        $given = 0;

        foreach ($orders->groupBy(fn (Order $order) => $order->customer->usual_driver_id) as $driverId => $group) {
            if ($trip = $trips->get($driverId)) {
                $given += $this->assign($group, $trip, $by);
            }
        }

        return $given;
    }

    /** The last day before $date that had orders, or null. */
    public function lastDay(string $date): ?string
    {
        $last = Order::query()
            ->where('delivery_date', '<', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->max('delivery_date');

        return $last === null ? null : (string) $last;
    }

    /**
     * Most customers order the same every day: make the orders of the last day
     * again for $date, for the customers who have no order on it yet. Rates and
     * discounts are the ones of the new day.
     *
     * @return int how many orders were made
     */
    public function copyLastDay(string $date, ?User $by = null): int
    {
        $last = $this->lastDay($date);

        if ($last === null) {
            throw new BusinessRuleException(__('There is no earlier day with orders to copy.'));
        }

        $have = Order::query()->where('delivery_date', $date)->where('status', '!=', OrderStatus::Cancelled)->select('customer_id');

        $orders = Order::query()
            ->with('customer', 'items')
            ->where('delivery_date', $last)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->whereNotIn('customer_id', $have)
            ->whereHas('customer', fn ($q) => $q->where('is_active', true)->where('is_random', false))
            ->orderBy('id')
            ->get();

        // The parts of a split order are one order again on the new day.
        $whole = $orders->groupBy(fn (Order $order) => $order->rootId());

        return DB::transaction(function () use ($whole, $date, $by): int {
            foreach ($whole as $parts) {
                $items = collect($this->covers->ordered($parts))
                    ->map(fn (float $quantity, string $type) => ['poultry_type' => PoultryType::from($type), 'quantity' => $quantity])
                    ->values()
                    ->all();

                $this->create($parts->firstOrFail()->customer, $date, $items, null, 'manual', $by);
            }

            return $whole->count();
        });
    }

    /**
     * Change an order that has not gone out yet.
     *
     * @param  list<ItemInput>  $items
     */
    public function update(Order $order, string $date, array $items, ?string $note = null): Order
    {
        if (! $order->status->isOpen()) {
            throw new BusinessRuleException(__('This order is already :status and cannot be changed.', ['status' => strtolower(__($order->status->label()))]));
        }

        $this->assertItems($items);

        DB::transaction(function () use ($order, $date, $items, $note) {
            // A new day means a new driver has to be chosen.
            $moved = $order->delivery_date !== $date;
            $oldTrip = $moved ? $order->trip : null;

            $order->update([
                'delivery_date' => $date,
                'note' => $note,
                'trip_id' => $moved ? null : $order->trip_id,
                'stop_number' => $moved ? null : $order->stop_number,
                'sent_at' => $moved ? null : $order->sent_at,
            ]);

            // A line that does not say its kg per maund keeps what it had; a new one gets the customer's usual one.
            $lines = $order->items()->get();
            $had = $lines->pluck('kg_per_maund', 'poultry_type.value');
            $before = $lines->groupBy(fn (OrderItem $i) => $i->poultry_type->value)->map(fn ($same) => (float) $same->sum(fn (OrderItem $i) => (float) $i->quantity))->all();
            $items = array_map(fn (array $item) => [
                ...$item,
                'kg_per_maund' => $item['kg_per_maund'] ?? (float) ($had[$item['poultry_type']->value] ?? $order->customer->broiler_kg_per_maund),
            ], $items);

            $order->items()->delete();
            $this->writeItems($order, $items);
            $this->routes->renumber($oldTrip);

            if ($moved) {
                $this->transfers->cancelFor($order);
            }

            // Less is wanted now: less has to come from another vehicle, or is given for another driver.
            $now = $order->items()->get();

            foreach ($before as $type => $quantity) {
                $left = (float) $now->where('poultry_type', PoultryType::from($type))->sum(fn (OrderItem $i) => (float) $i->quantity);

                if ($left < $quantity - 0.01) {
                    $this->transfers->takeLess($order, PoultryType::from($type), round($quantity - $left, 2));
                    $this->covers->limit($order, PoultryType::from($type), $left);
                }
            }
        });

        return $order->load('customer', 'items');
    }

    /**
     * Correct the selling rate (and discount) after delivery; the amount owed
     * follows. A bill that was typed by hand goes back to the rates.
     *
     * @param  array<int, float>  $rates  order item id => rate
     * @param  array<int, float>  $discounts  order item id => discount per kg / piece (missing = keep it)
     */
    public function updateRates(Order $order, array $rates, array $discounts = []): Order
    {
        DB::transaction(function () use ($order, $rates, $discounts) {
            foreach ($order->items as $item) {
                if (! array_key_exists($item->id, $rates)) {
                    continue;
                }

                $rate = round($rates[$item->id], 4);
                $discount = round($discounts[$item->id] ?? (float) $item->discount, 4);

                if ($discount > $rate) {
                    throw new BusinessRuleException(__('The discount cannot be more than the rate.'));
                }

                $item->update(['rate' => $rate, 'discount' => $discount]);
            }

            if ($order->status->isDelivered()) {
                $order->manual_amount = null;
                $this->writeBill($order);
            }
        });

        Activity::log('order.rates_changed', "Changed the rates on order {$order->number()}", $order);

        return $order->load('items');
    }

    /**
     * Type the bill of an order by hand, before or after delivery (null = back
     * to quantity x rate). Before delivery it is the price the driver sees and
     * the order is billed at. After delivery the amount owed changes at once;
     * money already paid above the new bill becomes the customer's credit.
     */
    public function setBill(Order $order, ?float $amount, ?User $by = null): Order
    {
        if (! $order->status->isOpen() && ! $order->status->isDelivered()) {
            throw new BusinessRuleException(__('This order is already :status and cannot be changed.', ['status' => strtolower(__($order->status->label()))]));
        }

        $before = $order->manual_amount;

        DB::transaction(function () use ($order, $amount) {
            $order->load('items', 'customer');
            $this->fillManualAmount($order, $amount);

            if (! $order->status->isDelivered()) {
                $order->save();

                return;
            }

            $this->writeBill($order);
            $this->payments->releaseOverpayment($order, "Bill changed on order {$order->number()}");
            $this->payments->useAdvance($order->customer);
        });

        $order->refresh()->load('customer', 'items');
        $this->logBill($order, $before, $by);

        return $order;
    }

    private function fillManualAmount(Order $order, ?float $amount): void
    {
        if ($amount !== null && $amount < 0) {
            throw new BusinessRuleException(__('The bill cannot be less than zero.'));
        }

        $order->manual_amount = $amount === null ? null : round($amount, 2);
    }

    /** Who typed which bill, when it is not what it was. */
    private function logBill(Order $order, ?string $before, ?User $by): void
    {
        if ($order->manual_amount === $before) {
            return;
        }

        Activity::log(
            'order.bill_changed',
            $order->manual_amount === null
                ? "Put the bill of order {$order->number()} for {$order->customer->name} back to the rate"
                : 'Set the bill of order '.$order->number()." for {$order->customer->name} to Rs ".number_format((float) $order->manual_amount).' by hand',
            $order,
            ['manual_before' => $before, 'manual_after' => $order->manual_amount, 'by_rate' => $order->rateAmount()],
            $by,
        );
    }

    /**
     * Work out what each line of a delivered order costs, and the total.
     *
     * By the rates: (delivered - dead) x (rate - discount). A bill typed by hand
     * is shared over the lines by what they are worth at the rates, so reports
     * per type add up to it; dead birds come off each line's share. What was
     * typed by hand for the dead birds comes off as it is, whatever the rate.
     */
    private function writeBill(Order $order): void
    {
        $items = $order->items;
        $shares = $order->manual_amount === null ? null : $this->shareBill($items, (float) $order->manual_amount);

        foreach ($items as $item) {
            $delivered = (float) $item->delivered_quantity;

            if ($item->manual_dead_amount !== null) {
                $full = round($shares === null ? $delivered * $item->netRate() : $shares[$item->id], 2);
                $off = (float) $item->manual_dead_amount;

                if ($off > $full) {
                    throw new BusinessRuleException(__('More cannot be taken off for dead :type than its bill (Rs :amount).', [
                        'type' => strtolower(__($item->poultry_type->label())),
                        'amount' => number_format($full, floor($full) === $full ? 0 : 2),
                    ]));
                }

                $item->amount = round($full - $off, 2);
                $item->save();

                continue;
            }

            $item->amount = round(match (true) {
                $shares === null => $item->billedQuantity() * $item->netRate(),
                $delivered > 0 => $shares[$item->id] * $item->billedQuantity() / $delivered,
                default => 0,
            }, 2);
            $item->save();
        }

        $order->total_amount = round((float) $items->sum(fn (OrderItem $i) => (float) $i->amount), 2);
        $order->save();
    }

    /**
     * @param  Collection<int, OrderItem>  $items
     * @return array<int, float> order item id => its part of the bill
     */
    private function shareBill(Collection $items, float $bill): array
    {
        $shares = $items->mapWithKeys(fn (OrderItem $i) => [$i->id => 0.0])->all();
        $handed = $items->filter(fn (OrderItem $i) => (float) $i->delivered_quantity > 0);
        $worth = $handed->mapWithKeys(fn (OrderItem $i) => [$i->id => (float) $i->delivered_quantity * $i->netRate()]);

        // No rates at all: share it by quantity.
        if ($worth->sum() <= 0) {
            $worth = $handed->mapWithKeys(fn (OrderItem $i) => [$i->id => (float) $i->delivered_quantity]);
        }

        $total = $worth->sum();
        $left = $bill;

        foreach ($worth as $id => $value) {
            // The last line takes what is left, so the parts add up to the bill.
            $shares[$id] = $id === $worth->keys()->last() ? $left : round($bill * $value / $total, 2);
            $left = round($left - $shares[$id], 2);
        }

        return $shares;
    }

    /**
     * A person has checked a WhatsApp or website order and it is fine. When it
     * already has a driver, it goes to their phone now.
     */
    public function confirm(Order $order): Order
    {
        if ($order->status === OrderStatus::NeedsConfirmation) {
            $order->update(['status' => OrderStatus::Pending]);

            $this->announceSent($this->push([$order]));
        }

        return $order;
    }

    public function cancel(Order $order, ?User $by = null): Order
    {
        if (! $order->status->isOpen()) {
            throw new BusinessRuleException(__('Only orders that are not delivered yet can be cancelled.'));
        }

        $trip = $order->trip;
        $order->update(['status' => OrderStatus::Cancelled, 'trip_id' => null, 'stop_number' => null, 'sent_at' => null]);
        $this->routes->renumber($trip);
        $this->transfers->cancelFor($order);

        Activity::log('order.cancelled', "Cancelled order {$order->number()} for {$order->customer->name}", $order, user: $by);

        return $order;
    }

    /**
     * Give orders to a driver and vehicle (or take them back with null). They
     * fall in line on the trip's route by the usual customer route, and show on
     * the driver's phone at once (see push).
     *
     * @param  iterable<Order>  $orders
     * @param  bool  $keepSequence  the orders are already in the sequence to deliver them in
     */
    public function assign(iterable $orders, ?Trip $trip, ?User $by = null, bool $keepSequence = false): int
    {
        $trip?->assertNotEnded();

        $assigned = collect();
        $sent = collect();

        DB::transaction(function () use ($orders, $trip, $assigned, $sent, $keepSequence) {
            $new = collect();
            $left = collect();

            foreach ($orders as $order) {
                if (! $order->status->isOpen()) {
                    throw new BusinessRuleException(__('Order :number is already :status.', ['number' => $order->number(), 'status' => strtolower(__($order->status->label()))]));
                }

                if ($trip && $trip->trip_date !== $order->delivery_date) {
                    throw new BusinessRuleException(__('Order :number is for a different day than this driver.', ['number' => $order->number()]));
                }

                // Made before the day's selling rate was set: the price is not final yet.
                if ($trip && $order->ratePending()) {
                    throw new BusinessRuleException(__("Order :number is still on an earlier day's rate. Set today's selling rate first, then give it to a driver.", ['number' => $order->number()]));
                }

                // Given to the same driver again: it keeps its place on the route.
                $stays = $trip && $order->trip_id === $trip->id && $order->stop_number !== null;

                if ($order->trip_id !== null && $order->trip_id !== $trip?->id) {
                    $left->push($order->trip_id);
                    // Birds another vehicle was to bring were for the driver it had.
                    $this->transfers->cancelFor($order, unlessFor: $trip);
                }

                $order->update([
                    'trip_id' => $trip?->id,
                    'stop_number' => $stays ? $order->stop_number : null,
                    'sent_at' => $trip ? $order->sent_at : null,
                ]);

                $assigned->push($order);

                if (! $stays) {
                    $new->push($order);
                }
            }

            if ($trip) {
                $this->routes->add($trip, $new, $keepSequence);
                $sent->push(...$this->push($assigned));
            }

            Trip::query()->findMany($left->unique())->each(fn (Trip $old) => $this->routes->renumber($old));
        });

        if ($trip && $assigned->isNotEmpty()) {
            Activity::log('orders.assigned', "Assigned {$assigned->count()} order(s) to {$trip->label()}", $trip, user: $by);

            $this->webhooks->dispatch(WebhookEvent::OrdersAssigned, [
                'trip' => $this->tripPayload($trip),
                'order_ids' => $assigned->pluck('id')->all(),
            ]);
        }

        $this->announceSent($sent);

        return $assigned->count();
    }

    /**
     * Giving is sending. Each of these orders that has a driver, is still to be
     * delivered, has been checked, and is not on the driver's phone yet goes
     * there now. A driver only sees orders marked this way.
     *
     * @param  iterable<Order>  $orders
     * @return Collection<int, Order> the orders that went out
     */
    private function push(iterable $orders): Collection
    {
        $sent = collect();

        foreach ($orders as $order) {
            $ready = $order->trip_id !== null
                && $order->sent_at === null
                && $order->status->isOpen()
                && $order->status !== OrderStatus::NeedsConfirmation;

            if ($ready) {
                $order->update(['sent_at' => now()]);
                $sent->push($order);
            }
        }

        // The first work on a driver's phone starts their trip.
        Trip::query()
            ->whereIn('id', $sent->pluck('trip_id')->unique())
            ->where('status', TripStatus::Planned)
            ->update(['status' => TripStatus::Dispatched, 'dispatched_at' => now()]);

        return $sent;
    }

    /**
     * Tell the outside systems which orders reached the drivers.
     *
     * @param  Collection<int, Order>  $sent
     */
    private function announceSent(Collection $sent): void
    {
        if ($sent->isEmpty()) {
            return;
        }

        $this->webhooks->dispatch(WebhookEvent::OrdersSent, [
            'orders' => OrderResource::collection(
                Order::query()->with('customer', 'items', 'trip.driver', 'trip.vehicle')->findMany($sent->pluck('id')),
            )->resolve(),
        ]);
    }

    /**
     * Kept for the API. Orders go to the drivers by themselves when they are
     * given (see push); this sends them once more and says what is missing.
     *
     * @param  iterable<Order>  $orders
     */
    public function send(iterable $orders, ?User $by = null): int
    {
        $sent = collect();

        DB::transaction(function () use ($orders, $sent) {
            foreach ($orders as $order) {
                if (! $order->status->isOpen()) {
                    continue;
                }

                if ($order->status === OrderStatus::NeedsConfirmation) {
                    throw new BusinessRuleException(__('Check and confirm order :number before sending it.', ['number' => $order->number()]));
                }

                if ($order->trip_id === null) {
                    throw new BusinessRuleException(__('Choose a driver for order :number before sending it.', ['number' => $order->number()]));
                }

                $order->trip?->assertNotEnded();

                $order->update(['sent_at' => now()]);
                $sent->push($order);
            }

            Trip::query()
                ->whereIn('id', $sent->pluck('trip_id')->unique())
                ->where('status', TripStatus::Planned)
                ->update(['status' => TripStatus::Dispatched, 'dispatched_at' => now()]);
        });

        if ($sent->isNotEmpty()) {
            Activity::log('orders.sent', "Sent {$sent->count()} order(s) to the drivers", user: $by);

            $this->webhooks->dispatch(WebhookEvent::OrdersSent, [
                'orders' => OrderResource::collection(
                    Order::query()->with('customer', 'items', 'trip.driver', 'trip.vehicle')->findMany($sent->pluck('id')),
                )->resolve(),
            ]);
        }

        return $sent->count();
    }

    /** The driver has left for the customer. */
    public function start(Order $order, ?User $by = null): Order
    {
        if (! in_array($order->status, [OrderStatus::Pending, OrderStatus::Collected, OrderStatus::InTransit], true)) {
            throw new BusinessRuleException(__('This order cannot be marked as on the way.'));
        }

        $order->update(['status' => OrderStatus::InTransit]);

        $this->webhooks->dispatch(WebhookEvent::DeliveryStarted, ['order' => $this->payload($order)]);

        return $order;
    }

    /**
     * Record what was handed over and any money taken on the spot.
     *
     * The bill follows what was really handed over, less or more than ordered.
     *
     * @param  array<int, float>  $quantities  order item id => delivered quantity (kg / pieces). Missing = everything ordered.
     * @param  bool|null  $partial  null = work it out from the quantities
     * @param  list<int>  $emptied  order item ids of which the driver gave all that was in the vehicle:
     *                              what the trip still shows of that type is not there, so it is weight loss
     * @param  float|false|null  $bill  the bill typed by hand; null = by the rates; false = leave it as it was set on the order
     * @param  array<int, float>  $rates  order item id => rate per kg / piece agreed at the door (missing = the order's rate)
     * @param  array<int, float>  $losses  order item id => weight loss typed by hand, for lines in $emptied (missing = all the trip still shows)
     */
    public function deliver(
        Order $order,
        array $quantities = [],
        float $amountCollected = 0,
        PaymentMethod $method = PaymentMethod::Cash,
        ?User $by = null,
        ?string $note = null,
        ?bool $partial = null,
        array $emptied = [],
        float|false|null $bill = false,
        array $rates = [],
        array $losses = [],
    ): Order {
        if ($order->status === OrderStatus::NeedsConfirmation) {
            throw new BusinessRuleException(__('Check and confirm this order before delivering it.'));
        }

        if (! $order->status->isOpen()) {
            throw new BusinessRuleException(__('This order is already :status.', ['status' => strtolower(__($order->status->label()))]));
        }

        if ($amountCollected < 0) {
            throw new BusinessRuleException(__('The amount collected cannot be less than zero.'));
        }

        $manualBefore = $order->manual_amount;
        $changed = [];

        DB::transaction(function () use ($order, $quantities, $amountCollected, $method, $by, $note, $partial, $emptied, $bill, $rates, $losses, $manualBefore, &$changed) {
            $order->load('items', 'customer');
            $short = false;

            foreach ($order->items as $item) {
                $delivered = round(max(0, (float) ($quantities[$item->id] ?? $item->quantity)), 2);
                $rate = $item->rate !== null
                    ? (float) $item->rate
                    : (SellingRate::rateFor($item->poultry_type, $order->delivery_date) ?? 0.0);
                $agreed = isset($rates[$item->id]) ? round($rates[$item->id], 4) : $rate;

                if ($agreed !== $rate) {
                    if ($agreed < (float) $item->discount) {
                        throw new BusinessRuleException(__('The discount cannot be more than the rate.'));
                    }

                    $changed[] = ['type' => $item->poultry_type->value, 'before' => $rate, 'after' => $agreed];
                    $rate = $agreed;
                }

                $item->update(['delivered_quantity' => $delivered, 'rate' => $rate]);
                $short = $short || $this->isShort($item, $delivered);
            }

            if ($order->items->sum(fn (OrderItem $i) => (float) $i->delivered_quantity) <= 0) {
                throw new BusinessRuleException(__('Nothing was delivered. Use "Delivery failed" instead.'));
            }

            if ($bill !== false) {
                $this->fillManualAmount($order, $bill);
            }

            $this->writeBill($order);

            $order->update([
                'status' => ($partial ?? $short) ? OrderStatus::PartiallyDelivered : OrderStatus::Delivered,
                'delivered_at' => now(),
                'note' => $note ?? $order->note,
                'failure_reason' => null,
            ]);

            foreach ($order->items as $item) {
                $this->stock->syncDelivery($order, $item, $by);
            }

            $this->loseWhatTheVehicleDidNotHave($order, $emptied, $losses, $by);
            $this->transfers->cancelFor($order);

            // Another driver still goes to this customer with a part of the order: they give what was
            // missing here. A bill typed for the whole part is shared with them.
            $wholeBill = $bill === false || ($bill !== null && $manualBefore !== null && abs($bill - (float) $manualBefore) < 0.01);

            if ($this->covers->passOn($order, $emptied, $wholeBill, $by) && $order->manual_amount !== null) {
                $this->writeBill($order);
            }

            if ($amountCollected > 0) {
                $this->payments->collect(
                    $order->customer, $amountCollected, today()->toDateString(), $method, $by, $order,
                    source: PaymentSource::Delivery,
                );
            }

            // Money the customer already has with us (an advance, or credit for
            // dead birds) comes off what is still unpaid.
            $this->payments->useAdvance($order->customer);

            $this->completeTripIfDone($order);
        });

        $order->refresh()->load('customer', 'items', 'trip.driver', 'trip.vehicle');

        $this->logBill($order, $manualBefore, $by);

        if ($changed !== []) {
            Activity::log('order.rates_changed', "Changed the rates on order {$order->number()} at the delivery", $order, ['rates' => $changed], $by);
        }

        Activity::log(
            'order.delivered',
            "Delivered order {$order->number()} to {$order->customer->name} (Rs ".number_format((float) $order->total_amount).')',
            $order,
            user: $by,
        );

        $this->webhooks->dispatch(
            $order->status === OrderStatus::PartiallyDelivered ? WebhookEvent::DeliveryPartial : WebhookEvent::DeliveryCompleted,
            ['order' => $this->payload($order), 'amount_collected' => round($amountCollected, 2)],
        );

        return $order;
    }

    /**
     * The driver was to give 38 kg (or this customer's kg a maund) and the vehicle had only 30: the birds lost
     * more weight than the standard. They said that was all of it, so what the
     * trip still shows of that type is written off as weight loss here, at
     * once, and the vehicle is empty. (Stock that really is left is weighed
     * when the vehicle is unloaded: see TripService::end.)
     *
     * A loss typed by hand is saved as it was typed; what it leaves over stays
     * on the vehicle.
     *
     * @param  list<int>  $emptied  order item ids
     * @param  array<int, float>  $losses  order item id => loss typed by hand, in kg / pieces as stored
     */
    private function loseWhatTheVehicleDidNotHave(Order $order, array $emptied, array $losses, ?User $by): void
    {
        $trip = $order->trip;

        if ($trip === null || $emptied === []) {
            return;
        }

        // One loss per type, kept with the first line of that type.
        foreach ($order->items->whereIn('id', $emptied)->unique('poultry_type') as $item) {
            $left = $this->stock->tripBalance($trip, $item->poultry_type);
            $typed = $losses[$item->id] ?? null;

            // Typed in kg on the scale: a few grams of rounding must not stay on the vehicle.
            if ($typed !== null && abs($typed - $left) > 0.02) {
                $left = round($typed, 2);
            }

            if ($left >= 0.01) {
                $this->stock->loss(
                    $item->poultry_type,
                    $left,
                    StockService::SHORT_AT_DELIVERY." ({$order->customer->name} {$order->number()})",
                    $trip,
                    $by,
                    $order->delivered_at?->toDateString(),
                    $item,
                );
            }
        }
    }

    /**
     * The customer called after the delivery: some of the birds were dead.
     * They do not pay for those, so the bill comes down by the dead quantity
     * at the rate they pay, or by the amount typed by hand.
     *
     *   Not paid yet: the customer simply owes less.
     *   Already paid (to the driver or the office): the money above the new
     *   bill is the customer's credit. It pays their old balance and other
     *   unpaid deliveries first; the rest is an advance that comes off their
     *   next delivery. What the driver took does not change.
     *
     * Saving again replaces what was written before (0 puts the bill back).
     * Stock does not move: the birds had already left the vehicle.
     *
     * @param  array<int, float>  $dead  order item id => dead quantity in kg / pieces, as stored
     * @param  array<int, float>  $amounts  order item id => money to take off, typed by hand (missing = by the rate)
     */
    public function reportDead(Order $order, array $dead, ?string $note = null, ?User $by = null, array $amounts = []): Order
    {
        if (! $order->status->isDelivered()) {
            throw new BusinessRuleException(__('Dead birds can only be taken off an order that was delivered.'));
        }

        $before = (float) $order->total_amount;
        $credited = 0.0;

        DB::transaction(function () use ($order, $dead, $amounts, $note, &$credited) {
            $order->load('items', 'customer');

            foreach ($order->items as $item) {
                if (! array_key_exists($item->id, $dead)) {
                    continue;
                }

                $quantity = round((float) $dead[$item->id], 2);

                if ($quantity < 0) {
                    throw new BusinessRuleException(__('The dead quantity cannot be less than zero.'));
                }

                if ($quantity > (float) $item->delivered_quantity) {
                    throw new BusinessRuleException(__('More :type cannot be dead than was delivered (:quantity).', [
                        'type' => strtolower(__($item->poultry_type->label())),
                        'quantity' => $item->describe($item->delivered_quantity),
                    ]));
                }

                $amount = isset($amounts[$item->id]) ? round((float) $amounts[$item->id], 2) : null;

                if ($amount !== null && $amount < 0) {
                    throw new BusinessRuleException(__('The amount taken off cannot be less than zero.'));
                }

                if ($amount !== null && $quantity <= 0) {
                    throw new BusinessRuleException(__('Type how much was dead too, not only the amount.'));
                }

                $item->dead_quantity = $quantity;
                $item->manual_dead_amount = $amount;
            }

            $this->writeBill($order);

            $any = $order->items->contains(fn (OrderItem $i) => (float) $i->dead_quantity > 0);

            $order->update([
                'dead_note' => $any ? ($note !== null && trim($note) !== '' ? trim($note) : null) : null,
                'dead_reported_at' => $any ? now() : null,
            ]);

            $credited = $this->payments->releaseOverpayment($order, "Dead birds on order {$order->number()}");
            $this->payments->useAdvance($order->customer);
        });

        $order->refresh()->load('customer', 'items');

        $deducted = $order->deadAmount();
        $birds = $order->items
            ->filter(fn (OrderItem $i) => (float) $i->dead_quantity > 0)
            ->map(fn (OrderItem $i) => $i->describe($i->dead_quantity).' '.strtolower($i->poultry_type->label()))
            ->implode(', ');

        Activity::log(
            'order.dead_birds',
            $deducted > 0
                ? 'Took Rs '.number_format($deducted)." off order {$order->number()} for {$order->customer->name}: dead birds ({$birds})"
                : "Removed the dead birds deduction from order {$order->number()} for {$order->customer->name}",
            $order,
            ['dead' => $birds, 'deducted' => $deducted, 'by_hand' => $order->items->contains(fn (OrderItem $i) => $i->manual_dead_amount !== null), 'bill_before' => $before, 'bill_after' => (float) $order->total_amount, 'credited' => $credited],
            $by,
        );

        return $order;
    }

    public function fail(Order $order, string $reason, ?User $by = null): Order
    {
        if (! $order->status->isOpen()) {
            throw new BusinessRuleException(__('This order is already :status.', ['status' => strtolower(__($order->status->label()))]));
        }

        DB::transaction(function () use ($order, $reason) {
            $order->items()->update(['delivered_quantity' => 0, 'amount' => 0]);
            $order->update(['status' => OrderStatus::Failed, 'failure_reason' => $reason, 'total_amount' => 0]);
            $this->transfers->cancelFor($order);
            $this->completeTripIfDone($order);
        });

        $order->load('customer', 'items', 'trip.driver', 'trip.vehicle');

        Activity::log('order.failed', "Delivery of order {$order->number()} failed: {$reason}", $order, user: $by);

        $this->webhooks->dispatch(WebhookEvent::DeliveryFailed, ['order' => $this->payload($order)]);

        return $order;
    }

    /**
     * Delete an order for good, whatever its status (an order entered by mistake).
     *
     * Its items and their stock movements go with it, so delivered stock is counted
     * back. Money already received on it is not lost: each payment moves on to the
     * customer's other unpaid deliveries (oldest first), and whatever is left stays
     * on the customer's account as an advance.
     */
    public function delete(Order $order, ?User $by = null): void
    {
        $number = $order->number();
        $customer = $order->customer;
        $moved = 0.0;

        DB::transaction(function () use ($order, &$moved) {
            $trip = $order->trip;
            $payments = Payment::query()->withBounced()->where('order_id', $order->id)->orderBy('id')->get();

            // Bounced payments no longer count: just unhook them from the order.
            $payments->where('status', ClearanceStatus::Bounced)->each(fn (Payment $p) => $p->update(['order_id' => null]));

            $counted = $payments->where('status', '!=', ClearanceStatus::Bounced);
            $moved = round((float) $counted->sum('amount'), 2);

            if ($counted->isNotEmpty()) {
                // Unhook first so the order no longer looks paid while the money moves.
                Payment::query()->whereKey($counted->modelKeys())->update(['order_id' => null]);

                $others = Order::query()
                    ->where('customer_id', $order->customer_id)
                    ->whereKeyNot($order->id)
                    ->whereIn('status', OrderStatus::delivered())
                    ->whereColumn('paid_amount', '<', 'total_amount')
                    ->orderBy('delivery_date')
                    ->orderBy('id')
                    ->get();

                $counted->each(fn (Payment $payment) => $this->movePayment($payment, $others, $order));
            }

            // What another driver was still to give for it is not needed any more.
            $this->covers->takeBack($order);
            $this->transfers->cancelFor($order);

            // The first part of a split order goes: the next one is the first now.
            $parts = Order::query()->where('split_from_id', $order->id)->orderBy('id')->pluck('id');

            if ($parts->isNotEmpty()) {
                Order::query()->whereKey($parts->all())->update(['split_from_id' => $parts->first()]);
                Order::query()->whereKey($parts->first())->update(['split_from_id' => null]);
            }

            // Items cascade, and their stock movements cascade with them.
            $order->delete();
            $this->routes->renumber($trip);
        });

        Activity::log(
            'order.deleted',
            "Deleted order {$number} for {$customer->name}".($moved > 0 ? ' (Rs '.number_format($moved).' paid on it moved to other deliveries)' : ''),
            $customer,
            ['order' => $number, 'moved' => $moved],
            $by,
        );
    }

    /**
     * Give one payment of a deleted order to the customer's other unpaid deliveries,
     * splitting it (same receipt) when it covers more than one; the rest is an advance.
     *
     * @param  Collection<int, Order>  $others
     */
    private function movePayment(Payment $payment, Collection $others, Order $deleted): void
    {
        $remaining = round((float) $payment->amount, 2);
        $first = true;

        $put = function (?Order $target, float $amount, float $before) use ($payment, &$first): void {
            $values = [
                'order_id' => $target?->id,
                'amount' => $amount,
                'balance_before' => $before,
                'balance_after' => round(max(0, $before - $amount), 2),
            ];

            if ($first) {
                $payment->update($values);
                $first = false;
            } else {
                $payment->replicate()->fill($values)->save();
            }
        };

        foreach ($others as $target) {
            $owed = $target->outstanding();

            if ($remaining <= 0) {
                return;
            }

            if ($owed <= 0) {
                continue;
            }

            $pay = min($remaining, $owed);
            $put($target, $pay, $owed);
            $target->update(['paid_amount' => round((float) $target->paid_amount + $pay, 2)]);
            $remaining = round($remaining - $pay, 2);
        }

        if ($remaining > 0) {
            $put(null, $remaining, 0.0);
            $payment->refresh();

            if ($payment->order_id === null) {
                $payment->update(['note' => trim("Advance (order {$deleted->number()} deleted). ".$payment->note)]);
            }
        }
    }

    /** Put a delivered, failed or cancelled order back to "pending" (a correction). */
    public function reopen(Order $order, ?User $by = null): Order
    {
        if ($order->status->isOpen()) {
            return $order;
        }

        if ($order->payments()->exists()) {
            throw new BusinessRuleException(__('Money has already been collected for this order. Remove the payment first.'));
        }

        DB::transaction(function () use ($order, $by) {
            $order->update([
                'status' => OrderStatus::Pending,
                'delivered_at' => null,
                'total_amount' => 0,
                'failure_reason' => null,
                'dead_note' => null,
                'dead_reported_at' => null,
            ]);

            foreach ($order->items as $item) {
                $item->update(['delivered_quantity' => null, 'dead_quantity' => 0, 'manual_dead_amount' => null, 'amount' => 0]);
                $this->stock->syncDelivery($order, $item, $by);
            }

            // Delivered again from the start: nobody has to give the rest for now.
            $this->covers->takeBack($order);
        });

        Activity::log('order.reopened', "Reopened order {$order->number()}", $order, user: $by);

        return $order;
    }

    /** Set the rate we sell at on a day; that day's open orders on the standard rate follow it. */
    public function setSellingRate(PoultryType $type, string $date, float $rate, ?User $by = null): SellingRate
    {
        return $this->saveSellingRate($type, $date, $rate, $by)['record'];
    }

    /**
     * Set several selling rates for one day at once ("today's rates").
     *
     * @param  array<string, float>  $rates  poultry type => rate per kg / piece
     * @return int how many open orders moved to the new rates
     */
    public function setSellingRates(string $date, array $rates, ?User $by = null): int
    {
        return DB::transaction(function () use ($date, $rates, $by): int {
            $orders = collect();

            foreach ($rates as $type => $rate) {
                $orders = $orders->merge($this->saveSellingRate(PoultryType::from($type), $date, $rate, $by)['orders']);
            }

            return $orders->unique()->count();
        });
    }

    /**
     * Open orders for the day whose lines still carry the standard rate (no rate yet,
     * or the rate that was in force until now) move to the new one. A special rate
     * typed for a customer is left alone.
     *
     * @return array{record: SellingRate, orders: Collection<int, int>}
     */
    private function saveSellingRate(PoultryType $type, string $date, float $rate, ?User $by): array
    {
        $rate = round($rate, 4);
        $previous = SellingRate::rateFor($type, $date);
        $existing = SellingRate::query()->where('rate_date', $date)->where('poultry_type', $type)->first();

        $record = SellingRate::updateOrCreate(
            ['rate_date' => $date, 'poultry_type' => $type],
            ['rate' => $rate, 'set_by' => $by?->id],
        );

        if ($existing === null || (float) $existing->rate !== $rate) {
            Activity::log(
                'selling_rate.set',
                "Set the {$type->label()} selling rate for {$date} to {$type->formatRate($rate)}".($previous !== null && $previous !== $rate ? " (was {$type->formatRate($previous)})" : ''),
                $record,
                ['poultry_type' => $type->value, 'date' => $date, 'rate' => $rate, 'previous' => $previous],
                $by,
            );
        }

        $lines = OrderItem::query()
            ->where('poultry_type', $type)
            ->whereIn('order_id', Order::query()->where('delivery_date', $date)->whereIn('status', OrderStatus::open())->select('id'))
            ->where(fn ($q) => $q->whereNull('rate')->when($previous !== null && $previous !== $rate, fn ($q) => $q->orWhere('rate', $previous)));

        $orders = $lines->clone()->distinct()->pluck('order_id');
        $lines->update(['rate' => $rate]);

        return ['record' => $record, 'orders' => $orders];
    }

    /**
     * @param  list<ItemInput>  $items
     */
    private function writeItems(Order $order, array $items): void
    {
        foreach ($items as $item) {
            $rate = $item['rate'] ?? SellingRate::rateFor($item['poultry_type'], $order->delivery_date);
            $discount = round($item['discount'] ?? 0, 4);

            $order->items()->create([
                'poultry_type' => $item['poultry_type'],
                'quantity' => round($item['quantity'], 2),
                // Only broiler is counted in maund.
                'kg_per_maund' => $item['poultry_type']->losesWeight() ? ($item['kg_per_maund'] ?? Unit::DELIVERY_KG_PER_MAUND) : Unit::DELIVERY_KG_PER_MAUND,
                'rate' => $rate,
                // A usual discount bigger than the day's rate stops at the rate.
                'discount' => $rate === null ? $discount : min($discount, (float) $rate),
            ]);
        }
    }

    /**
     * @param  list<ItemInput>  $items
     */
    private function assertItems(array $items): void
    {
        if ($items === []) {
            throw new BusinessRuleException(__('Add at least one item to the order.'));
        }

        foreach ($items as $item) {
            if ($item['quantity'] <= 0) {
                throw new BusinessRuleException(__('Enter a quantity greater than zero.'));
            }

            $discount = $item['discount'] ?? 0;

            if ($discount < 0) {
                throw new BusinessRuleException(__('The discount cannot be less than zero.'));
            }

            if (isset($item['rate']) && $discount > $item['rate']) {
                throw new BusinessRuleException(__('The discount cannot be more than the rate.'));
            }
        }
    }

    /** Pieces must match exactly; weighed birds may be a little under. */
    private function isShort(OrderItem $item, float $delivered): bool
    {
        $ordered = (float) $item->quantity;

        return $item->poultry_type->baseUnit() === Unit::Piece
            ? $delivered < $ordered
            : $delivered < $ordered * self::WEIGHT_TOLERANCE;
    }

    private function completeTripIfDone(Order $order): void
    {
        if ($order->trip_id === null) {
            return;
        }

        $open = Order::query()
            ->where('trip_id', $order->trip_id)
            ->whereKeyNot($order->id)
            ->whereIn('status', OrderStatus::open())
            ->exists();

        if (! $open) {
            Trip::query()->whereKey($order->trip_id)->update(['status' => TripStatus::Completed, 'completed_at' => now()]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(Order $order): array
    {
        return (new OrderResource($order->loadMissing('customer', 'items', 'trip.driver', 'trip.vehicle')))->resolve();
    }

    /**
     * @return array<string, mixed>
     */
    private function tripPayload(Trip $trip): array
    {
        return [
            'id' => $trip->id,
            'date' => $trip->trip_date,
            'driver' => $trip->driver->only(['id', 'name', 'phone']),
            'vehicle' => $trip->vehicle->only(['id', 'name', 'plate_number']),
        ];
    }

    /**
     * What customers ordered for a day, per poultry type (cancelled and failed
     * orders left out). With $openOnly, only what is still to be delivered.
     *
     * @return Collection<string, float>
     */
    public function demand(string $date, bool $openOnly = false): Collection
    {
        // A shortage another driver makes up is in both orders; what is still open counts in full.
        $twice = $openOnly ? collect() : OrderCover::query()
            ->selectRaw('poultry_type as kind, SUM(quantity) as total')
            ->whereIn('to_order_id', Order::query()->where('delivery_date', $date)->whereNotIn('status', [OrderStatus::Cancelled, OrderStatus::Failed])->select('id'))
            ->groupBy('poultry_type')
            ->toBase()
            ->pluck('total', 'kind');

        return OrderItem::query()
            ->selectRaw('poultry_type as kind, SUM(quantity) as total')
            ->whereIn('order_id', Order::query()
                ->where('delivery_date', $date)
                ->when(
                    $openOnly,
                    fn ($q) => $q->whereIn('status', OrderStatus::open()),
                    fn ($q) => $q->whereNotIn('status', [OrderStatus::Cancelled, OrderStatus::Failed]),
                )
                ->select('id'))
            ->groupBy('poultry_type')
            ->toBase()
            ->pluck('total', 'kind')
            ->map(fn ($total, $kind) => round((float) $total - (float) ($twice[$kind] ?? 0), 2));
    }
}
