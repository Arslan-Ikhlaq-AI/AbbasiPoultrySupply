<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\TransferStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PurchasePlanItem;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Shares the waiting orders of a day over the trips, in route order, so that no
 * vehicle gets more than it has. Orders of 8, 10, 16, 10 and 14 maund and a
 * vehicle with 40: after three orders 6 maund are left, and the fourth needs 10.
 * Then either
 *   split   the order is divided: 6 maund with this vehicle, 4 with the next
 *   pickup  this driver delivers all 10 and takes 4 from the next vehicle on the road
 *   whole   the order stays in one piece and goes with the next vehicle
 *
 * The office chooses the trips and sees the plan before anything is given.
 *
 * Room is counted in kg as stored (40 a maund). Layer is counted in pieces and
 * takes no room here.
 *
 * @phpstan-type Cut array{order_id: int, how: string, from_trip_id: int, to_trip_id: int, items: array<int, float>}
 */
class TripPlanService
{
    public const WAYS = ['split', 'pickup', 'whole'];

    /** Less room than half a maund is not worth cutting an order for. */
    private const MIN_ROOM = 20.0;

    private const ROUNDING = 0.02;

    public function __construct(
        private readonly OrderService $orders,
        private readonly OrderSplitService $splits,
        private readonly TripTransferService $transfers,
    ) {}

    /**
     * What each trip has to bring, and what it has (or will have) for it, in kg.
     *
     * @param  Collection<int, Trip>  $trips
     * @return array<int, array{needs: float, has: float|null, capacity: float|null, limit: float|null}>
     */
    public function loads(Collection $trips): array
    {
        $ids = $trips->pluck('id')->all();
        $kg = [PoultryType::Broiler, PoultryType::Breeder];

        $needs = Order::query()->with('items')->whereIn('trip_id', $ids)
            ->whereNotIn('status', [OrderStatus::Cancelled, OrderStatus::Failed])->get()
            ->groupBy('trip_id')
            // What a customer really got counts, more or less than ordered.
            ->map(fn (Collection $orders) => (float) $orders->sum(fn (Order $o) => $o->items->whereIn('poultry_type', $kg)
                ->sum(fn (OrderItem $i) => (float) ($o->status->isDelivered() ? $i->delivered_quantity : $i->quantity))));

        $onIt = StockMovement::query()->whereIn('trip_id', $ids)->whereIn('poultry_type', $kg)->whereNull('trip_transfer_id')
            ->where('type', '!=', StockMovementType::Delivered)
            ->selectRaw('trip_id, SUM(vehicle_change) as total')->groupBy('trip_id')->toBase()->pluck('total', 'trip_id');
        $coming = PurchasePlanItem::query()->whereIn('trip_id', $ids)->whereIn('poultry_type', $kg)->where('status', PickupStatus::Pending)
            ->selectRaw('trip_id, SUM(quantity) as total')->groupBy('trip_id')->toBase()->pluck('total', 'trip_id');

        $moves = TripTransfer::query()->whereIn('poultry_type', $kg)->where('status', '!=', TransferStatus::Cancelled)
            ->where(fn ($q) => $q->whereIn('from_trip_id', $ids)->orWhereIn('to_trip_id', $ids))->get();
        $moved = fn (string $side, int $id): float => (float) $moves->where($side, $id)->sum(fn (TripTransfer $t) => (float) ($t->moved_quantity ?? $t->quantity));

        return $trips->mapWithKeys(function (Trip $trip) use ($needs, $onIt, $coming, $moved): array {
            $has = round((float) ($onIt[$trip->id] ?? 0) + (float) ($coming[$trip->id] ?? 0), 2);
            $has = $has > self::ROUNDING ? $has : null;
            $capacity = $trip->vehicle->capacity_kg === null ? null : (float) $trip->vehicle->capacity_kg;
            $limits = array_filter([$has, $capacity], fn (?float $v) => $v !== null);

            return [$trip->id => [
                // What another vehicle brings needs no room here; what it carries for another one does.
                'needs' => round(($needs[$trip->id] ?? 0) + $moved('from_trip_id', $trip->id) - $moved('to_trip_id', $trip->id), 2),
                'has' => $has,
                'capacity' => $capacity,
                'limit' => $limits === [] ? null : min($limits),
            ]];
        })->all();
    }

    /**
     * @param  array<int, float>  $limits  trip id => the kg it can bring, in the order the trips are filled
     * @param  string  $way  split | pickup | whole
     * @param  array<int, string>  $ways  order id => another way, for that order
     * @return array{trips: list<array<string, mixed>>, cuts: list<array<string, mixed>>, left: list<array<string, mixed>>, order_ids: list<int>}
     */
    public function preview(string $date, array $limits, string $way, array $ways = []): array
    {
        $trips = $this->trips($date, $limits);
        $orders = $this->waiting($date);
        $plan = $this->share($orders, $trips, $limits, $way, $ways);
        $byId = $orders->keyBy('id');

        $items = fn (Order $order, array $quantities): array => $order->items
            ->filter(fn (OrderItem $i) => ($quantities[$i->id] ?? 0) > 0)
            ->map(fn (OrderItem $i) => ['poultry_type' => $i->poultry_type->value, 'quantity' => round($quantities[$i->id], 2), 'kg_per_maund' => (float) $i->kg_per_maund])
            ->values()->all();

        return [
            'trips' => $trips->map(fn (Trip $trip): array => [
                'trip_id' => $trip->id,
                'label' => $trip->label(),
                'limit' => $limits[$trip->id],
                'before' => $plan['before'][$trip->id],
                'total' => round($limits[$trip->id] - $plan['room'][$trip->id], 2),
                'stops' => array_map(fn (array $stop): array => [
                    'order_id' => $stop['order_id'],
                    'number' => $byId[$stop['order_id']]->number(),
                    'customer' => $byId[$stop['order_id']]->customer->name,
                    'items' => $items($byId[$stop['order_id']], $stop['items']),
                    'part' => $stop['part'],
                ], $plan['stops'][$trip->id] ?? []),
            ])->values()->all(),
            'cuts' => array_map(fn (array $cut): array => [
                ...$cut,
                'customer' => $byId[$cut['order_id']]->customer->name,
                'from' => $trips[$cut['from_trip_id']]->label(),
                'to' => $trips[$cut['to_trip_id']]->label(),
                'items' => $items($byId[$cut['order_id']], $cut['items']),
            ], $plan['cuts']),
            'left' => array_map(fn (int $id): array => [
                'order_id' => $id,
                'number' => $byId[$id]->number(),
                'customer' => $byId[$id]->customer->name,
                'items' => $items($byId[$id], $byId[$id]->items->mapWithKeys(fn (OrderItem $i) => [$i->id => (float) $i->quantity])->all()),
            ], $plan['left']),
            'order_ids' => $orders->modelKeys(),
        ];
    }

    /**
     * Give the orders as in the preview.
     *
     * @param  array<int, float>  $limits
     * @param  array<int, string>  $ways
     * @param  array<int, int>  $seen  the orders that were in the preview
     * @return array{orders: int, left: int}
     */
    public function apply(string $date, array $limits, string $way, array $ways, array $seen, ?User $by = null): array
    {
        return DB::transaction(function () use ($date, $limits, $way, $ways, $seen, $by): array {
            $trips = $this->trips($date, $limits);
            $orders = $this->waiting($date);

            if ($orders->modelKeys() != array_values($seen)) {
                throw new BusinessRuleException(__('The orders have changed since you looked. Check the plan again.'));
            }

            $plan = $this->share($orders, $trips, $limits, $way, $ways);
            $byId = $orders->keyBy('id');
            $given = 0;

            foreach ($plan['stops'] as $tripId => $stops) {
                // Only the first part: the others are made by the split below.
                $mine = collect($stops)->filter(fn (array $stop) => $stop['part'] !== 'rest')->map(fn (array $stop) => $byId[$stop['order_id']]);

                if ($mine->isNotEmpty()) {
                    $given += $this->orders->assign($mine->all(), $trips[$tripId], $by);
                }
            }

            foreach ($plan['cuts'] as $cut) {
                $order = $byId[$cut['order_id']];

                if ($cut['how'] === 'split') {
                    $this->splits->split($order, $cut['items'], $trips[$cut['to_trip_id']], $by);

                    continue;
                }

                foreach ($order->items as $item) {
                    if (($cut['items'][$item->id] ?? 0) > 0) {
                        $this->transfers->plan($trips[$cut['to_trip_id']], $trips[$cut['from_trip_id']], $item->poultry_type, $cut['items'][$item->id], $order, $by);
                    }
                }
            }

            return ['orders' => $given, 'left' => count($plan['left'])];
        });
    }

    /**
     * @param  Collection<int, Order>  $orders  in route order
     * @param  Collection<int, Trip>  $trips  by id, in the order they are filled
     * @param  array<int, float>  $limits
     * @param  array<int, string>  $ways
     * @return array{stops: array<int, list<array{order_id: int, items: array<int, float>, part: string|null}>>, cuts: list<Cut>, left: list<int>, room: array<int, float>, before: array<int, float>}
     */
    private function share(Collection $orders, Collection $trips, array $limits, string $way, array $ways): array
    {
        $loads = $this->loads($trips->values());
        $ids = $trips->keys()->all();
        $before = array_map(fn (array $load) => $load['needs'], $loads);
        $room = [];

        foreach ($ids as $id) {
            $room[$id] = round($limits[$id] - $before[$id], 2);
        }

        $stops = [];
        $cuts = [];
        $left = [];
        $at = 0;

        foreach ($orders as $order) {
            $all = $order->items->mapWithKeys(fn (OrderItem $i) => [$i->id => (float) $i->quantity])->all();
            $weight = $this->weight($order, $all);
            $how = $ways[$order->id] ?? $way;
            $here = $ids[$at];
            $later = array_slice($ids, $at + 1);

            if ($weight <= $room[$here] + self::ROUNDING) {
                $stops[$here][] = ['order_id' => $order->id, 'items' => $all, 'part' => null];
                $room[$here] = round($room[$here] - $weight, 2);

                continue;
            }

            $over = round($weight - max(0, $room[$here]), 2);

            if ($how !== 'whole' && $room[$here] >= self::MIN_ROOM) {
                $helper = collect($later)->first(fn (int $id) => $room[$id] >= $over - self::ROUNDING);

                if ($how === 'pickup' && $helper !== null) {
                    [, $carried] = $this->cut($order, $all, $room[$here]);
                    $stops[$here][] = ['order_id' => $order->id, 'items' => $all, 'part' => null];
                    $cuts[] = ['order_id' => $order->id, 'how' => 'pickup', 'from_trip_id' => $here, 'to_trip_id' => $helper, 'items' => $carried];
                    $room[$here] = 0.0;
                    $room[$helper] = round($room[$helper] - $over, 2);
                    $at++;

                    continue;
                }

                $free = array_filter($later, fn (int $id) => $room[$id] >= self::MIN_ROOM || $room[$id] >= $over - self::ROUNDING);

                if (array_sum(array_map(fn (int $id) => $room[$id], $free)) >= $over - self::ROUNDING) {
                    [$keeps, $rest] = $this->cut($order, $all, $room[$here]);
                    $stops[$here][] = ['order_id' => $order->id, 'items' => $keeps, 'part' => 'first'];
                    $room[$here] = 0.0;

                    foreach ($free as $i => $id) {
                        $needed = $this->weight($order, $rest);
                        [$takes, $rest] = $needed <= $room[$id] + self::ROUNDING ? [$rest, []] : $this->cut($order, $rest, $room[$id]);
                        $stops[$id][] = ['order_id' => $order->id, 'items' => $takes, 'part' => 'rest'];
                        $cuts[] = ['order_id' => $order->id, 'how' => 'split', 'from_trip_id' => $here, 'to_trip_id' => $id, 'items' => $takes];
                        $room[$id] = round($room[$id] - $this->weight($order, $takes), 2);
                        $at = (int) array_search($id, $ids, true);

                        if ($rest === []) {
                            break;
                        }
                    }

                    continue;
                }
            }

            // In one piece with the first later vehicle that has room for it.
            $next = collect($later)->first(fn (int $id) => $room[$id] >= $weight - self::ROUNDING);

            if ($next === null) {
                $left[] = $order->id;

                continue;
            }

            $stops[$next][] = ['order_id' => $order->id, 'items' => $all, 'part' => null];
            $room[$next] = round($room[$next] - $weight, 2);
            $at = (int) array_search($next, $ids, true);
        }

        return ['stops' => $stops, 'cuts' => $cuts, 'left' => $left, 'room' => $room, 'before' => $before];
    }

    /**
     * The first $room kg of an order, and the rest. Pieces (layer) stay with the first part.
     *
     * @param  array<int, float>  $quantities  order item id => kg / pieces
     * @return array{0: array<int, float>, 1: array<int, float>}
     */
    private function cut(Order $order, array $quantities, float $room): array
    {
        $first = [];
        $rest = [];

        foreach ($order->items as $item) {
            $quantity = $quantities[$item->id] ?? 0.0;

            if ($quantity <= 0) {
                continue;
            }

            $takes = $item->poultry_type === PoultryType::Layer ? $quantity : min($quantity, round(max(0, $room), 2));
            $room -= $item->poultry_type === PoultryType::Layer ? 0 : $takes;

            if ($takes > 0) {
                $first[$item->id] = $takes;
            }

            if ($quantity - $takes > self::ROUNDING) {
                $rest[$item->id] = round($quantity - $takes, 2);
            }
        }

        return [$first, $rest];
    }

    /** @param  array<int, float>  $quantities */
    private function weight(Order $order, array $quantities): float
    {
        return round((float) $order->items
            ->filter(fn (OrderItem $i) => $i->poultry_type !== PoultryType::Layer)
            ->sum(fn (OrderItem $i) => $quantities[$i->id] ?? 0), 2);
    }

    /**
     * Orders nobody has yet, as on the usual route. Those on an earlier day's rate have to wait.
     *
     * @return Collection<int, Order>
     */
    private function waiting(string $date): Collection
    {
        return Order::query()
            ->with('customer', 'items')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->whereNull('trip_id')
            ->whereIn('status', OrderStatus::open())
            ->get()
            ->reject(fn (Order $o) => $o->ratePending())
            ->sortBy(fn (Order $o) => [$o->customer->route_position ?? Customer::OFF_ROUTE, $o->customer->name, $o->id])
            ->values();
    }

    /**
     * @param  array<int, float>  $limits
     * @return Collection<int, Trip> by id, in the order of $limits
     */
    private function trips(string $date, array $limits): Collection
    {
        $trips = Trip::query()->with('driver', 'vehicle')->where('trip_date', $date)->whereNull('ended_at')->whereKey(array_keys($limits))->get()->keyBy('id');

        if ($limits === [] || $trips->count() !== count($limits)) {
            throw new BusinessRuleException(__('Choose trips of this day that have not ended.'));
        }

        return collect(array_keys($limits))->mapWithKeys(fn (int $id) => [$id => $trips->get($id)]);
    }
}
