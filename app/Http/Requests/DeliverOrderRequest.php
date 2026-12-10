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
            'items.*.delivered_quantity' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'items.*.unit' => ['nullable', Rule::enum(Unit::class)],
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

            $unit = Unit::tryFrom((string) ($row['unit'] ?? ''));

            $quantities[(int) $row['id']] = $type->toBase(
                (float) $row['delivered_quantity'],
                $unit && $type->allows($unit) ? $unit : null,
            );
        }

        return $quantities;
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
