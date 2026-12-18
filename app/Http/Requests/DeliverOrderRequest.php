<?php

namespace App\Http\Requests;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Models\Order;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DeliverOrderRequest extends FormRequest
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
            // Leave "items" out to deliver exactly what was ordered.
            'items' => ['nullable', 'array'],
            'items.*.id' => ['required', 'integer'],
            'items.*.delivered_quantity' => ['required_without:items.*.delivered_weight', 'nullable', 'numeric', 'min:0', 'max:1000000'],
            'items.*.unit' => ['nullable', Rule::enum(Unit::class)],
            // Instead of delivered_quantity: the kg on the customer's scale (38 kg is a maund of broiler).
            'items.*.delivered_weight' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            // That was all of this type in the vehicle: what is missing is saved as weight loss.
            'items.*.nothing_left' => ['nullable', 'boolean'],
            'amount_collected' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'note' => ['nullable', 'string', 'max:500'],
            'partial' => ['nullable', 'boolean'],
        ];
    }

    /**
     * Delivered quantities in kg / pieces, keyed by order item id.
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

            if (($row['delivered_weight'] ?? '') !== '' && $row['delivered_weight'] !== null) {
                $quantities[(int) $row['id']] = $type->fromDeliveryWeight((float) $row['delivered_weight']);

                continue;
            }

            $unit = Unit::tryFrom((string) ($row['unit'] ?? ''));

            $quantities[(int) $row['id']] = $type->toBase(
                (float) $row['delivered_quantity'],
                $unit && $type->allows($unit) ? $unit : null,
            );
        }

        return $quantities;
    }

    /**
     * The order lines of which the driver gave all that was in the vehicle.
     *
     * @return list<int> order item ids
     */
    public function emptied(Order $order): array
    {
        $ids = $order->items->modelKeys();
        $emptied = [];

        foreach ($this->validated('items') ?? [] as $row) {
            if (filter_var($row['nothing_left'] ?? false, FILTER_VALIDATE_BOOLEAN) && in_array((int) $row['id'], $ids, true)) {
                $emptied[] = (int) $row['id'];
            }
        }

        return $emptied;
    }

    public function amountCollected(): float
    {
        return (float) ($this->validated('amount_collected') ?? 0);
    }

    public function paymentMethod(): PaymentMethod
    {
        return PaymentMethod::tryFrom((string) $this->validated('method')) ?? PaymentMethod::Cash;
    }

    public function partial(): ?bool
    {
        return $this->has('partial') && $this->input('partial') !== null ? $this->boolean('partial') : null;
    }
}
