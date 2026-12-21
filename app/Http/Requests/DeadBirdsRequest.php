<?php

namespace App\Http\Requests;

use App\Models\Order;
use App\Models\OrderItem;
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
            // Money to take off, typed by hand. Empty = dead quantity x rate.
            'items.*.dead_amount' => ['nullable', 'numeric', 'gt:0', 'max:1000000000'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * Dead quantities as they are stored, keyed by order item id. A kg of
     * broiler is weight in the customer's hand (38 kg to the maund, or what the order says).
     *
     * @return array<int, float>
     */
    public function quantities(Order $order): array
    {
        $lines = $order->items->keyBy('id');
        $quantities = [];

        foreach ($this->validated('items') ?? [] as $row) {
            $line = $lines->get((int) $row['id']);

            if (! $line instanceof OrderItem) {
                continue; // not a line of this order
            }

            $quantities[(int) $row['id']] = $line->fromWeight((float) ($row['dead_quantity'] ?? 0));
        }

        return $quantities;
    }

    /**
     * The amounts typed by hand, keyed by order item id.
     *
     * @return array<int, float>
     */
    public function amounts(): array
    {
        $amounts = [];

        foreach ($this->validated('items') ?? [] as $row) {
            if (isset($row['dead_amount'])) {
                $amounts[(int) $row['id']] = (float) $row['dead_amount'];
            }
        }

        return $amounts;
    }

    public function note(): ?string
    {
        return $this->validated('note');
    }
}
