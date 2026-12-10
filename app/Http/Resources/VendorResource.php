<?php

namespace App\Http\Resources;

use App\Models\Vendor;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Vendor
 */
class VendorResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'kind' => $this->kind,
            'contact_person' => $this->contact_person,
            'phone' => $this->phone,
            'phone_display' => $this->phoneDisplay(),
            'location' => $this->location,
            'notes' => $this->notes,
            'is_active' => $this->is_active,
            'opening_balance' => (float) $this->opening_balance,
            // What we owe the vendor. Only present when the sums were loaded.
            'balance' => $this->when(
                array_key_exists('purchases_sum_amount', $this->resource->getAttributes()),
                fn () => $this->balance(),
            ),
        ];
    }
}
