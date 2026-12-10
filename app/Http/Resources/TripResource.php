<?php

namespace App\Http\Resources;

use App\Models\Trip;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Trip
 */
class TripResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'date' => $this->trip_date,
            'status' => $this->status->value,
            'note' => $this->note,
            'dispatched_at' => $this->dispatched_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'label' => $this->label(),
            // The vehicle can be shared in shifts: shift 1 has it first, then hands it to shift 2.
            'shift' => $this->shift,
            'shift_count' => $this->shiftCount(),
            'driver' => [
                'id' => $this->driver->id,
                'name' => $this->driver->name,
                'phone' => $this->driver->phone,
                'phone_display' => $this->driver->phoneDisplay(),
            ],
            'vehicle' => [
                'id' => $this->vehicle->id,
                'name' => $this->vehicle->name,
                'plate_number' => $this->vehicle->plate_number,
                'capacity_kg' => $this->vehicle->capacity_kg,
            ],
            'orders_count' => $this->whenCounted('orders'),
            'pickups_count' => $this->whenCounted('pickups'),
        ];
    }
}
