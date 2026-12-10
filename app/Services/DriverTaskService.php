<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PickupResource;
use App\Http\Resources\TripResource;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;

/**
 * What a driver sees and may touch: only their own trip, and only the
 * pickups and orders the office has sent to them.
 */
class DriverTaskService
{
    public function tripFor(User $user, string $date): ?Trip
    {
        $driver = $user->driver;

        if ($driver === null) {
            return null;
        }

        return Trip::query()->with('driver', 'vehicle')->where('driver_id', $driver->id)->where('trip_date', $date)->first();
    }

    /**
     * The driver's task list for a day, ready for the mobile app.
     *
     * @return array<string, mixed>
     */
    public function tasks(User $user, string $date): array
    {
        $trip = $this->tripFor($user, $date);

        if ($trip === null) {
            return ['date' => $date, 'trip' => null, 'pickups' => [], 'deliveries' => [], 'summary' => null];
        }

        $pickups = PurchasePlanItem::query()
            ->with('vendor')
            ->where('trip_id', $trip->id)
            ->where('status', '!=', PickupStatus::Cancelled)
            ->whereNotNull('sent_at')
            ->orderBy('id')
            ->get();

        $orders = Order::query()
            ->with('customer', 'items')
            ->where('trip_id', $trip->id)
            ->whereNotNull('sent_at')
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderBy('id')
            ->get();

        return [
            'date' => $date,
            'trip' => (new TripResource($trip))->resolve(),
            // Step 1: collect from these vendors.
            'pickups' => PickupResource::collection($pickups)->resolve(),
            // Step 2: deliver to these customers.
            'deliveries' => OrderResource::collection($orders)->resolve(),
            'summary' => [
                'pickups_total' => $pickups->count(),
                'pickups_done' => $pickups->where('status', PickupStatus::Collected)->count(),
                'deliveries_total' => $orders->count(),
                'deliveries_done' => $orders->filter(fn (Order $o) => ! $o->status->isOpen())->count(),
                'cash_collected' => round((float) $orders->sum('paid_amount'), 2),
            ],
        ];
    }

    /**
     * @throws AuthorizationException
     */
    public function authorizePickup(User $user, PurchasePlanItem $pickup): void
    {
        if ($user->allowed('operations')) {
            return;
        }

        $mine = $pickup->trip_id !== null
            && $pickup->trip?->driver_id === $user->driver?->id
            && $pickup->isSent();

        if (! $mine) {
            throw new AuthorizationException('This pickup is not on your list.');
        }
    }

    /**
     * @throws AuthorizationException
     */
    public function authorizeOrder(User $user, Order $order): void
    {
        if ($user->allowed('operations')) {
            return;
        }

        $mine = $order->trip_id !== null
            && $order->trip?->driver_id === $user->driver?->id
            && $order->sent_at !== null;

        if (! $mine) {
            throw new AuthorizationException('This delivery is not on your list.');
        }
    }
}
