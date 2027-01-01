<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Exceptions\BusinessRuleException;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * What a driver sells on the way, beyond the orders the office gave them: to a
 * regular customer, or to somebody new (a "random" customer). The birds are
 * handed over there and then, so the order is saved as delivered.
 */
class DriverSaleService
{
    public function __construct(
        private readonly OrderService $orders,
        private readonly TripRouteService $routes,
        private readonly StockService $stock,
    ) {}

    /**
     * The regular customers to choose from, in route order, each with the order
     * they already have for the day, and the day's rates per kg / piece.
     *
     * @return array{customers: list<array<string, mixed>>, rates: array<string, float|null>}
     */
    public function options(Trip $trip): array
    {
        $orders = Order::query()
            ->where('delivery_date', $trip->trip_date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderBy('id')
            ->get()
            ->groupBy('customer_id');

        $customers = Customer::query()->active()->regular()->byRoute()->get()
            ->map(function (Customer $customer) use ($orders, $trip): array {
                $today = $orders->get($customer->id, collect());
                $open = $today->filter(fn (Order $o) => $o->status->isOpen());
                $mine = $open->first(fn (Order $o) => $o->trip_id === $trip->id && $o->sent_at !== null);

                return [
                    'id' => $customer->id,
                    'name' => $customer->name,
                    'phone' => $customer->phone,
                    'phone_display' => $customer->phoneDisplay(),
                    'area' => $customer->area,
                    'kg_per_maund' => (float) $customer->broiler_kg_per_maund,
                    // Rs off per kg / piece.
                    'discounts' => array_map(fn (array $d) => $d['per_base'], $customer->discounts()),
                    // Still to deliver on this trip: change that order, do not make a second one.
                    'open_order_id' => $mine?->id,
                    // mine | elsewhere (another driver, or still at the office) | delivered | null
                    'order_today' => match (true) {
                        $mine !== null => 'mine',
                        $open->isNotEmpty() => 'elsewhere',
                        $today->contains(fn (Order $o) => $o->status->isDelivered()) => 'delivered',
                        default => null,
                    },
                ];
            })
            ->all();

        return [
            'customers' => array_values($customers),
            'rates' => array_map(fn (array $row) => $row['rate'], SellingRate::forDay($trip->trip_date)),
        ];
    }

    /** The sale this phone has sent before, when its answer got lost on the way. */
    public function alreadySaved(Trip $trip, string $clientRef): ?Order
    {
        return Order::query()->where('trip_id', $trip->id)->where('client_ref', $clientRef)->first();
    }

    /**
     * Somebody new, saved as a random customer. A random customer who buys
     * again is known by the number.
     *
     * @throws ValidationException when the number is a regular customer's
     */
    public function randomCustomer(string $name, string $phone): Customer
    {
        $known = Customer::query()->where('phone', $phone)->first();

        if ($known === null) {
            return Customer::create(['name' => $name, 'phone' => $phone, 'is_random' => true, 'source' => 'driver']);
        }

        if (! $known->is_active) {
            throw ValidationException::withMessages(['customer.phone' => __('This number is of :name, who is marked inactive. Ask the office.', ['name' => $known->name])]);
        }

        if (! $known->is_random) {
            throw ValidationException::withMessages(['customer.phone' => __('This number is of :name. Choose them from the regular customers.', ['name' => $known->name])]);
        }

        return $known;
    }

    /**
     * @param  callable(): Customer  $customer  called inside the transaction: a sale that fails leaves no customer behind
     * @param  list<array{poultry_type: PoultryType, quantity: float, rate?: float|null}>  $items
     */
    public function sell(
        Trip $trip,
        string $clientRef,
        callable $customer,
        array $items,
        float $amountCollected = 0,
        PaymentMethod $method = PaymentMethod::Cash,
        ?float $bill = null,
        ?string $note = null,
        ?User $by = null,
    ): Order {
        return DB::transaction(function () use ($trip, $clientRef, $customer, $items, $amountCollected, $method, $bill, $note, $by): Order {
            // One sale at a time per trip: a second tap finds the first one saved.
            Trip::query()->whereKey($trip->id)->lockForUpdate()->first();

            if ($saved = $this->alreadySaved($trip, $clientRef)) {
                return $saved;
            }

            $buyer = $customer();
            $this->assertOnVehicle($trip, $items);
            $this->assertRated($trip, $items, $bill);

            // On the trip from the start, so it never goes to the customer's usual driver.
            $order = $this->orders->create($buyer, $trip->trip_date, $items, $note, 'driver', $by, trip: $trip, clientRef: $clientRef);
            $this->routes->putNow($trip, $order);

            return $this->orders->deliver($order, [], $amountCollected, $method, $by, bill: $bill ?? false);
        });
    }

    /**
     * The customer wants more, less or another type than was ordered. A line
     * the order already had keeps its rate, discount and kg per maund.
     *
     * @param  list<array{id: int|null, poultry_type: PoultryType, quantity: float, rate: float|null}>  $items
     */
    public function change(Order $order, array $items, ?User $by = null): Order
    {
        $order->load('items', 'customer');
        $before = $this->describe($order);
        $had = $order->items->keyBy('id');

        $lines = array_map(function (array $item) use ($had, $order): array {
            /** @var OrderItem|null $line */
            $line = $item['id'] === null ? null : $had->get($item['id']);

            if ($item['id'] !== null && $line?->poultry_type !== $item['poultry_type']) {
                throw new BusinessRuleException(__('This order was changed meanwhile. Refresh and try again.'));
            }

            return [
                'poultry_type' => $item['poultry_type'],
                'quantity' => $item['quantity'],
                'rate' => $line?->rate === null ? null : (float) $line->rate,
                'discount' => $line === null ? $order->customer->discountFor($item['poultry_type']) : (float) $line->discount,
                'kg_per_maund' => $line === null ? null : (float) $line->kg_per_maund,
            ];
        }, $items);

        return DB::transaction(function () use ($order, $lines, $before, $by): Order {
            $this->orders->update($order, $order->delivery_date, $lines, $order->note);
            $order->refresh()->load('customer', 'items');
            $after = $this->describe($order);

            if ($after !== $before) {
                // A bill typed by hand was for the old quantities.
                if ($order->manual_amount !== null) {
                    $this->orders->setBill($order, null, $by);
                }

                Activity::log(
                    'order.changed_by_driver',
                    "Changed order {$order->number()} for {$order->customer->name} on the way: {$before} is now {$after}",
                    $order,
                    user: $by,
                );
            }

            return $order;
        });
    }

    private function describe(Order $order): string
    {
        return $order->items->map(fn (OrderItem $i) => $i->describe($i->quantity).' '.$i->poultry_type->label())->implode(', ');
    }

    /** @param  list<array{poultry_type: PoultryType, quantity: float}>  $lines */
    private function assertOnVehicle(Trip $trip, array $lines): void
    {
        foreach (PoultryType::cases() as $type) {
            $wanted = collect($lines)->where('poultry_type', $type)->sum('quantity');

            if ($wanted > 0) {
                $this->stock->assertOnVehicle($trip, $type, $wanted);
            }
        }
    }

    /**
     * Without any rate the bill would be zero and nobody would notice.
     *
     * @param  list<array{poultry_type: PoultryType, quantity: float, rate?: float|null}>  $lines
     */
    private function assertRated(Trip $trip, array $lines, ?float $bill): void
    {
        foreach ($bill === null ? $lines : [] as $line) {
            if (($line['rate'] ?? SellingRate::rateFor($line['poultry_type'], $trip->trip_date)) === null) {
                throw new BusinessRuleException(__('Enter the rate of :type.', ['type' => __($line['poultry_type']->label())]));
            }
        }
    }
}
