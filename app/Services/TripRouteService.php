<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The route of one trip: its orders numbered 1, 2, 3... in the order the
 * driver delivers them. Orders fall in line by the usual customer route when
 * they are given to the driver, the office may change the order for this trip
 * only, and the driver has to follow it.
 */
class TripRouteService
{
    /**
     * Everything on the trip, first stop first.
     *
     * @return Collection<int, Order>
     */
    public function stops(Trip $trip): Collection
    {
        return $trip->orders()->with('customer')->where('status', '!=', OrderStatus::Cancelled)->inRouteOrder()->get();
    }

    /**
     * Give orders that were just put on this trip their place: each one goes in
     * front of the first stop that comes later on the usual route. Stops already
     * done or being driven to stay ahead, and a route the office changed by hand
     * keeps its order.
     *
     * @param  iterable<Order>  $orders
     * @param  bool  $keepSequence  take the orders in the sequence given (a vehicle
     *                              handed over half-way) and not by the usual route
     */
    public function add(Trip $trip, iterable $orders, bool $keepSequence = false): void
    {
        $sequence = collect($orders)->pluck('id')->flip();

        if ($sequence->isEmpty()) {
            return;
        }

        [$added, $route] = $this->stops($trip)->partition(fn (Order $order) => $sequence->has($order->id));

        $added = $added
            ->sortBy($keepSequence
                ? fn (Order $order) => $sequence[$order->id]
                : fn (Order $order) => [$this->usualPlace($order), $order->id])
            ->values()
            ->all();

        $route = $route->values();
        $driving = $route->search(fn (Order $order) => $order->status === OrderStatus::InTransit);
        $result = [];

        foreach ($route as $i => $stop) {
            $mayGoBefore = $stop->status->isOpen() && ($driving === false || $i > $driving);

            while ($mayGoBefore && $added !== [] && $this->usualPlace($added[0]) < $this->usualPlace($stop)) {
                $result[] = array_shift($added)->id;
            }

            $result[] = $stop->id;
        }

        $this->write([...$result, ...array_column($added, 'id')]);
    }

    /** Sold on the way: it comes before every stop still to do. */
    public function putNow(Trip $trip, Order $order): void
    {
        [$open, $done] = $this->stops($trip)
            ->reject(fn (Order $stop) => $stop->id === $order->id)
            ->partition(fn (Order $stop) => $stop->status->isOpen());

        $this->write([...$done->modelKeys(), $order->id, ...$open->modelKeys()]);
    }

    /**
     * Change the order of the stops still to do, for this trip only. Finished
     * stops keep their number.
     *
     * @param  array<int, int>  $orderIds  the open orders, first stop first
     */
    public function reorder(Trip $trip, array $orderIds, ?User $by = null): void
    {
        DB::transaction(function () use ($trip, $orderIds) {
            $stops = $this->stops($trip);
            $open = $stops->filter(fn (Order $order) => $order->status->isOpen())->modelKeys();

            // Delivered or taken back while the office was looking at the route: leave those out.
            $wanted = array_values(array_unique(array_intersect($orderIds, $open)));

            // Given to the driver meanwhile: the office has not seen where it goes yet.
            if (count($wanted) !== count($open)) {
                throw new BusinessRuleException(__('New deliveries were added to this trip. Look at the route again, then save it.'));
            }

            $sequence = [];

            foreach ($stops as $order) {
                $sequence[] = $order->status->isOpen() ? (int) array_shift($wanted) : $order->id;
            }

            $this->write($sequence);
        });

        Activity::log('trip.route_changed', "Changed the route of {$trip->loadMissing('driver', 'vehicle')->label()}", $trip, ['orders' => $orderIds], $by);
    }

    /** Close the gap after an order has left the trip: 1, 3 becomes 1, 2. */
    public function renumber(?Trip $trip): void
    {
        if ($trip !== null) {
            $this->write($this->stops($trip)->modelKeys());
        }
    }

    /**
     * The stop the driver has to do now: the first one on their phone that is not finished.
     */
    public function nextStop(Trip $trip): ?Order
    {
        return $trip->orders()
            ->with('customer')
            ->whereNotNull('sent_at')
            ->whereIn('status', OrderStatus::open())
            ->inRouteOrder()
            ->first();
    }

    /** The driver may only work on the stop whose turn it is. */
    public function assertTurn(Order $order): void
    {
        if ($order->trip === null || ! $order->status->isOpen()) {
            return;
        }

        $next = $this->nextStop($order->trip);

        if ($next !== null && $next->id !== $order->id) {
            throw new BusinessRuleException(__('This is not your next stop. Finish :name first, or ask the office to change the route.', ['name' => $next->customer->name]));
        }
    }

    /** Customers without a place on the usual route come last. */
    private function usualPlace(Order $order): int
    {
        return $order->customer->route_position ?? PHP_INT_MAX;
    }

    /**
     * @param  array<int, int>  $orderIds  first stop first
     */
    private function write(array $orderIds): void
    {
        $current = Order::query()->whereKey($orderIds)->pluck('stop_number', 'id');

        foreach (array_values($orderIds) as $i => $id) {
            if ($current[$id] !== $i + 1) {
                Order::query()->whereKey($id)->update(['stop_number' => $i + 1]);
            }
        }
    }
}
