<?php

namespace App\Http\Resources;

use App\Models\StockMovement;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin StockMovement
 */
class StockMovementResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'date' => $this->movement_date,
            'poultry_type' => $this->poultry_type->value,
            'unit' => $this->poultry_type->baseUnit()->value,
            'type' => $this->type->value,
            'type_label' => $this->type->label(),
            'quantity' => (float) $this->quantity,
            'warehouse_change' => (float) $this->warehouse_change,
            'vehicle_change' => (float) $this->vehicle_change,
            'reason' => $this->reason,
            'trip' => $this->trip_id && $this->relationLoaded('trip') && $this->trip ? [
                'id' => $this->trip->id,
                'label' => $this->trip->label(),
            ] : null,
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->only(['id', 'name'])),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
