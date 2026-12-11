<?php

namespace App\Http\Resources;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Models\DailyRate;
use App\Support\Farm;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin DailyRate
 */
class RateResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            // The day the vendor gave the rate.
            'date' => $this->rate_date,
            // The day we buy at it: the purchase plan and reports go by this.
            'settlement_date' => $this->settlement_date,
            'poultry_type' => $this->poultry_type->value,
            'unit' => $this->poultry_type->baseUnit()->value,
            'rate' => (float) $this->rate,
            // Broiler is also quoted per maund (40 kg).
            'rate_per_maund' => $this->poultry_type === PoultryType::Broiler
                ? round((float) $this->rate * Unit::KG_PER_MAUND, 2)
                : null,
            'quantity' => $this->quantity,
            'note' => $this->note,
            // Where to collect: {name, address, phone, phone_display}, or null.
            'farm' => Farm::of($this->resource)->toArray(),
            'source' => $this->source->value,
            'is_selected' => $this->is_selected,
            'updated_at' => $this->updated_at?->toIso8601String(),
            'vendor' => $this->whenLoaded('vendor', fn () => [
                'id' => $this->vendor->id,
                'name' => $this->vendor->name,
                'kind' => $this->vendor->kind,
                'contact_person' => $this->vendor->contact_person,
                'phone' => $this->vendor->phone,
                'phone_display' => $this->vendor->phoneDisplay(),
                'location' => $this->vendor->location,
            ]),
        ];
    }
}
