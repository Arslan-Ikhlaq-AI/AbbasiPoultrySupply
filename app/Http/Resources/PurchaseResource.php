<?php

namespace App\Http\Resources;

use App\Models\Purchase;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Purchase
 */
class PurchaseResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'date' => $this->purchase_date,
            'kind' => $this->kind->value,
            'poultry_type' => $this->poultry_type->value,
            'unit' => $this->poultry_type->baseUnit()->value,
            'quantity' => (float) $this->quantity,
            // What reached the warehouse, and what was lost on the way.
            'received' => $this->received(),
            'short' => $this->shortfall(),
            'rate' => (float) $this->rate,
            'amount' => (float) $this->amount,
            'note' => $this->note,
            'vendor' => $this->whenLoaded('vendor', fn () => $this->vendor->only(['id', 'name', 'kind'])),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->only(['id', 'name'])),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
