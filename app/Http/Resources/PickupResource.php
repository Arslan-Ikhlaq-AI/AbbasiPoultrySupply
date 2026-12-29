<?php

namespace App\Http\Resources;

use App\Enums\PickupStatus;
use App\Models\PurchasePlanItem;
use App\Services\GuaranteeService;
use App\Support\Farm;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * One line of a purchase plan: a pickup from a vendor.
 *
 * @mixin PurchasePlanItem
 */
class PickupResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            // The day of its purchase plan. Only where the plan is loaded (the Trips page links to it).
            'plan_date' => $this->whenLoaded('plan', fn () => $this->plan?->plan_date),
            'poultry_type' => $this->poultry_type->value,
            'unit' => $this->poultry_type->baseUnit()->value,
            'quantity' => (float) $this->quantity,
            'rate' => $this->rate === null ? null : (float) $this->rate,
            'estimated_amount' => $this->estimatedAmount(),
            'status' => $this->status->value,
            'collected_quantity' => $this->collected_quantity === null ? null : (float) $this->collected_quantity,
            'collected_at' => $this->collected_at?->toIso8601String(),
            // The vendor is paid only for what is delivered (weak or ill birds).
            'on_guarantee' => (bool) $this->on_guarantee,
            // On guarantee and collected: {finished, delivered, warehouse, died, given_back, left,
            // open_orders, agreed_amount}. Until it is finished the quantities are a suggestion,
            // worked out from the trip; "left" is what somebody has to say where it goes.
            'guarantee' => $this->guarantee(),
            // What the vendor is paid for, in kg / pieces: 0 until collected, and until a guarantee is finished.
            'payable_quantity' => $this->payableQuantity(),
            // Rs: payable_quantity x rate, or what was agreed with the vendor for a guarantee.
            'payable_amount' => $this->payableAmount(),
            // Who entered the collected amount (the driver's or office user's name), when loaded.
            'collected_by' => $this->relationLoaded('collector') ? $this->collector?->name : null,
            // When it went to the driver's app: as soon as it has a driver and a rate. Null until then.
            'sent_at' => $this->sent_at?->toIso8601String(),
            'note' => $this->note,
            // Where to collect: {name, address, phone, phone_display}, or null when the vendor gave no farm.
            'farm' => Farm::of($this->resource)->toArray(),
            'vendor' => [
                'id' => $this->vendor->id,
                'name' => $this->vendor->name,
                'kind' => $this->vendor->kind,
                'contact_person' => $this->vendor->contact_person,
                'phone' => $this->vendor->phone,
                'phone_display' => $this->vendor->phoneDisplay(),
                'location' => $this->vendor->location,
            ],
            'trip' => $this->trip_id && $this->relationLoaded('trip') && $this->trip
                ? (new TripResource($this->trip))->resolve($request)
                : null,
        ];
    }

    /**
     * @return array<string, bool|float|int|null>|null
     */
    private function guarantee(): ?array
    {
        if (! $this->on_guarantee || $this->status !== PickupStatus::Collected) {
            return null;
        }

        return $this->guarantee_finished_at === null
            ? ['finished' => false, ...app(GuaranteeService::class)->suggestion($this->resource), 'agreed_amount' => null]
            : [
                'finished' => true,
                'delivered' => $this->deliveredQuantity(),
                'warehouse' => (float) $this->warehouse_quantity,
                'died' => (float) $this->died_quantity,
                'given_back' => (float) $this->given_back_quantity,
                'left' => 0.0,
                'open_orders' => 0,
                'agreed_amount' => $this->agreed_amount === null ? null : (float) $this->agreed_amount,
            ];
    }
}
