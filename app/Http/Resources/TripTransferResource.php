<?php

namespace App\Http\Resources;

use App\Models\Trip;
use App\Models\TripTransfer;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Load "from", "to" (with driver and vehicle) and "order.customer" first.
 *
 * @mixin TripTransfer
 */
class TripTransferResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $side = fn (Trip $trip): array => [
            'trip_id' => $trip->id,
            'driver' => $trip->driver->name,
            'phone' => $trip->driver->phone,
            'plate_number' => $trip->vehicle->plate_number,
        ];

        return [
            'id' => $this->id,
            'status' => $this->status->value,
            'poultry_type' => $this->poultry_type->value,
            // Planned, and what was really taken (kg / pieces).
            'quantity' => (float) $this->quantity,
            'moved_quantity' => $this->moved_quantity === null ? null : (float) $this->moved_quantity,
            'note' => $this->note,
            'done_at' => $this->done_at?->toIso8601String(),
            'from' => $side($this->from),
            'to' => $side($this->to),
            // The delivery the birds are for.
            'order' => $this->order === null ? null : [
                'id' => $this->order->id,
                'number' => $this->order->number(),
                'customer' => $this->order->customer->name,
                'kg_per_maund' => (float) ($this->order->items->firstWhere('poultry_type', $this->poultry_type)->kg_per_maund ?? 0) ?: null,
            ],
        ];
    }
}
