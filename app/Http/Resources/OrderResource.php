<?php

namespace App\Http\Resources;

use App\Models\Order;
use App\Models\OrderItem;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Order
 */
class OrderResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number(),
            'delivery_date' => $this->delivery_date,
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'source' => $this->source,
            'note' => $this->note,
            'failure_reason' => $this->failure_reason,
            // Place on the trip's route (1 = delivered first); null while it has no driver.
            'stop_number' => $this->stop_number,
            // The trip that delivers it; null while it has no driver.
            'trip_id' => $this->trip_id,
            'sent_at' => $this->sent_at?->toIso8601String(),
            'delivered_at' => $this->delivered_at?->toIso8601String(),
            // Ordered quantity x rate: what the order should be worth.
            'estimated_amount' => $this->estimatedAmount(),
            // Taken off by discounts (on what was delivered, or ordered before that).
            'discount_amount' => $this->discountAmount(),
            // Made before the day's selling rate was set: may not go to a driver yet.
            'rate_pending' => $this->ratePending(),
            // Delivered quantity x rate: what the customer actually owes for it.
            'total_amount' => (float) $this->total_amount,
            // Taken off the bill for birds the customer found dead after the delivery
            // (total_amount is already after it), and what they said.
            'dead_amount' => $this->deadAmount(),
            'dead_note' => $this->dead_note,
            'dead_reported_at' => $this->dead_reported_at?->toIso8601String(),
            'paid_amount' => (float) $this->paid_amount,
            'outstanding' => $this->outstanding(),
            'payment_status' => $this->paymentStatus(),
            'customer' => $this->whenLoaded('customer', fn () => [
                'id' => $this->customer->id,
                'name' => $this->customer->name,
                'phone' => $this->customer->phone,
                'phone_display' => $this->customer->phoneDisplay(),
                'address' => $this->customer->address,
                'area' => $this->customer->area,
                // Place on the usual delivery route.
                'route_position' => $this->customer->route_position,
                'needs_review' => $this->customer->needs_review,
            ]),
            'items' => $this->items->map(fn (OrderItem $item) => [
                'id' => $item->id,
                'poultry_type' => $item->poultry_type->value,
                'unit' => $item->poultry_type->baseUnit()->value,
                'quantity' => (float) $item->quantity,
                // What the customer gets on the scale. Broiler is counted at 40 kg per maund in
                // "quantity" and handed over at 38 kg per maund; other types are the same number.
                'delivery_weight' => $item->poultry_type->deliveryWeight($item->quantity),
                'rate' => $item->rate === null ? null : (float) $item->rate,
                // Off the rate, per kg / per piece; net_rate is what the customer pays.
                'discount' => (float) $item->discount,
                'net_rate' => $item->rate === null ? null : $item->netRate(),
                'delivered_quantity' => $item->delivered_quantity === null ? null : (float) $item->delivered_quantity,
                'delivered_weight' => $item->poultry_type->deliveryWeight($item->delivered_quantity),
                // Found dead by the customer: stored like the quantity, and as they weighed it.
                'dead_quantity' => (float) $item->dead_quantity,
                'dead_weight' => (float) $item->poultry_type->deliveryWeight($item->dead_quantity),
                'amount' => (float) $item->amount,
            ])->values(),
            'trip' => $this->trip_id && $this->relationLoaded('trip') && $this->trip
                ? (new TripResource($this->trip))->resolve($request)
                : null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
