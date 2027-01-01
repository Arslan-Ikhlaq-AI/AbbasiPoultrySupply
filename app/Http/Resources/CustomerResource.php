<?php

namespace App\Http\Resources;

use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Customer
 */
class CustomerResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $balance = $this->balance();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'phone' => $this->phone,
            'phone_display' => $this->phoneDisplay(),
            'contact_person' => $this->contact_person,
            'address' => $this->address,
            'area' => $this->area,
            'usual_driver_id' => $this->usual_driver_id,
            // Place on the usual delivery route (1 = visited first); null = not on it yet.
            'route_position' => $this->route_position,
            'notes' => $this->notes,
            'opening_balance' => (float) $this->opening_balance,
            'credit_limit' => $this->credit_limit === null ? null : (float) $this->credit_limit,
            // Usual discount per type: as typed (amount + unit) and per kg / piece.
            'discounts' => $this->discounts(),
            // The kg of broiler they get for a maund; new orders start with it.
            'broiler_kg_per_maund' => (float) $this->broiler_kg_per_maund,
            'is_active' => $this->is_active,
            'needs_review' => $this->needs_review,
            // Bought from a driver on the way; false = a regular customer.
            'is_random' => $this->is_random,
            'source' => $this->source,
            // What the customer owes us (negative = paid in advance).
            'balance' => $balance,
            'over_limit' => $this->credit_limit !== null && $balance > (float) $this->credit_limit,
            'orders_count' => $this->whenCounted('orders'),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
