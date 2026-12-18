<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Models\Order;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Birds a customer found dead after a delivery, per line of the order.
 * Weights are as the customer weighed them (kg); layer is in pieces.
 */
class DeadBirdsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['required', 'integer'],
            // Empty or 0 = none dead on this line.
            'items.*.dead_quantity' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * Dead quantities as they are stored, keyed by order item id. A kg of
     * broiler is weight in the customer's hand (38 kg to the maund).
     *
     * @return array<int, float>
     */
    public function quantities(Order $order): array
    {
        $types = $order->items->pluck('poultry_type', 'id');
        $quantities = [];

        foreach ($this->validated('items') ?? [] as $row) {
            $type = $types->get((int) $row['id']);

            if (! $type instanceof PoultryType) {
                continue; // not a line of this order
            }

            $quantities[(int) $row['id']] = $type->soldToBase((float) ($row['dead_quantity'] ?? 0));
        }

        return $quantities;
    }

    public function note(): ?string
    {
        return $this->validated('note');
    }
}
