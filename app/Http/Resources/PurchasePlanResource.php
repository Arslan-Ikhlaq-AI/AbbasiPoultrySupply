<?php

namespace App\Http\Resources;

use App\Models\PurchasePlan;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin PurchasePlan
 */
class PurchasePlanResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'date' => $this->plan_date,
            'status' => $this->status->value,
            'note' => $this->note,
            'stock_options' => $this->stock_options ?? (object) [],
            'confirmed_at' => $this->confirmed_at?->toIso8601String(),
            'sent_at' => $this->sent_at?->toIso8601String(),
            'items' => PickupResource::collection($this->items)->resolve($request),
        ];
    }
}
