<?php

namespace App\Http\Resources;

use App\Models\Payment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Payment
 */
class PaymentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'receipt' => $this->receipt,
            'amount' => (float) $this->amount,
            'paid_on' => $this->paid_on,
            'method' => $this->method->value,
            'method_label' => $this->method->label(),
            'source' => $this->source->value,
            // cleared (received) | pending (waiting to clear) | bounced
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'reference' => $this->reference,
            'cleared_on' => $this->cleared_on,
            'bounced_on' => $this->bounced_on,
            'status_note' => $this->status_note,
            // What the money paid off: one delivery, the opening balance, or kept as advance.
            'kind' => match (true) {
                $this->order_id !== null => 'delivery',
                (float) $this->balance_before > 0 => 'opening_balance',
                default => 'advance',
            },
            'balance_before' => (float) $this->balance_before,
            'balance_after' => (float) $this->balance_after,
            'note' => $this->note,
            'customer' => $this->whenLoaded('customer', fn () => [
                'id' => $this->customer->id,
                'name' => $this->customer->name,
                'phone_display' => $this->customer->phoneDisplay(),
            ]),
            'order' => $this->order_id && $this->relationLoaded('order') && $this->order ? [
                'id' => $this->order->id,
                'number' => $this->order->number(),
                'delivery_date' => $this->order->delivery_date,
            ] : null,
            'collected_by' => $this->whenLoaded('collector', fn () => $this->collector?->only(['id', 'name'])),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
