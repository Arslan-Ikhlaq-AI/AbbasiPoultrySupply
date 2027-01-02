<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\TransferStatus;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\TripResource;
use App\Http\Resources\TripTransferResource;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\TripTransfer;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * The driver's work on paper, for when there is no internet: everything the
 * driver's app shows (see DriverTaskService), and what it keeps folded or
 * locked, for every trip of a day. Only reads; nothing is changed.
 */
class DriverSheetService
{
    public function __construct(
        private readonly TripService $numbers,
        private readonly VehicleStockService $vehicleStock,
        private readonly OrderCoverService $covers,
    ) {}

    /**
     * For the office: every trip of the day, running or ended, and what has no driver yet.
     *
     * @return array<string, mixed>
     */
    public function day(string $date): array
    {
        $orders = Order::query()
            ->with('customer', 'items')
            ->withRatePending()
            ->where('delivery_date', $date)
            ->whereNull('trip_id')
            ->whereIn('status', OrderStatus::open())
            ->get()
            ->sortBy(fn (Order $o) => [$o->customer->route_position ?? Customer::OFF_ROUTE, $o->customer->name, $o->id])
            ->values();
        $this->covers->describe($orders);

        $pickups = PurchasePlanItem::query()
            ->with('vendor')
            ->whereHas('plan', fn ($plan) => $plan->where('plan_date', $date))
            ->whereNull('trip_id')
            ->where('status', '!=', PickupStatus::Cancelled)
            ->orderBy('id')
            ->get();

        return [
            'date' => $date,
            'trips' => $this->trips($date),
            'waiting' => [
                'pickups' => PickupResource::collection($pickups)->resolve(),
                'deliveries' => OrderResource::collection($orders)->resolve(),
            ],
        ];
    }

    /**
     * For one driver: their own trips, with only what the office has sent to them.
     *
     * @return array<string, mixed>
     */
    public function forDriver(?Driver $driver, string $date): array
    {
        return [
            'date' => $date,
            'trips' => $driver === null ? [] : $this->trips($date, $driver),
            'waiting' => ['pickups' => [], 'deliveries' => []],
        ];
    }

    /**
     * The trips that deliver on the day, were made on it, or collect from a vendor on it.
     *
     * @return list<array<string, mixed>>
     */
    private function trips(string $date, ?Driver $driver = null): array
    {
        $trips = Trip::query()
            ->with('driver', 'vehicle')
            ->when($driver !== null, fn ($q) => $q->where('driver_id', $driver?->id))
            ->where(fn ($q) => $q
                ->where('trip_date', $date)
                ->orWhere('created_date', $date)
                ->orWhereHas('pickups', fn ($p) => $p
                    ->where('status', '!=', PickupStatus::Cancelled)
                    ->whereHas('plan', fn ($plan) => $plan->where('plan_date', $date))))
            ->orderBy('trip_date')
            ->orderBy('id')
            ->get();

        return array_values($this->numbers->number($trips)
            ->map(fn (Trip $trip) => $this->trip($trip, $driver !== null))
            ->all());
    }

    /** @return array<string, mixed> */
    private function trip(Trip $trip, bool $sentOnly): array
    {
        $pickups = PurchasePlanItem::query()
            ->with('vendor')
            ->where('trip_id', $trip->id)
            ->where('status', '!=', PickupStatus::Cancelled)
            ->when($sentOnly, fn (Builder $q) => $q->whereNotNull('sent_at'))
            ->orderBy('id')
            ->get();

        $orders = Order::query()
            ->with('customer', 'items')
            ->withRatePending()
            ->where('trip_id', $trip->id)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->when($sentOnly, fn (Builder $q) => $q->whereNotNull('sent_at'))
            ->inRouteOrder()
            ->get();
        $this->covers->describe($orders);

        $open = $orders->filter(fn (Order $o) => $o->status->isOpen());

        return [
            'trip' => (new TripResource($trip))->resolve(),
            'pickups' => PickupResource::collection($pickups)->resolve(),
            'deliveries' => OrderResource::collection($orders)->resolve(),
            'transfers' => TripTransferResource::collection($this->transfers($trip))->resolve(),
            'vehicle_stock' => $this->vehicleStock->forTrip($trip, $pickups, $orders),
            'next_driver' => $trip->nextShift()?->driver->name,
            'summary' => [
                'pickups_total' => $pickups->count(),
                'pickups_done' => $pickups->where('status', PickupStatus::Collected)->count(),
                'deliveries_total' => $orders->count(),
                'deliveries_done' => $orders->count() - $open->count(),
                'to_take' => round((float) $open->sum(fn (Order $o) => $o->estimatedAmount()), 2),
                'collected' => round((float) $orders->sum('paid_amount'), 2),
            ],
        ];
    }

    /** @return Collection<int, TripTransfer> */
    private function transfers(Trip $trip): Collection
    {
        return TripTransfer::query()
            ->with('from.driver', 'from.vehicle', 'to.driver', 'to.vehicle', 'order.customer', 'order.items')
            ->where(fn ($q) => $q->where('from_trip_id', $trip->id)->orWhere('to_trip_id', $trip->id))
            ->where('status', '!=', TransferStatus::Cancelled)
            ->orderBy('id')
            ->get();
    }
}
