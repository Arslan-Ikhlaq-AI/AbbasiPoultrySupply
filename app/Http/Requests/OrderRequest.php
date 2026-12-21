<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Requests\Concerns\ReadsQuantities;
use Illuminate\Foundation\Http\FormRequest;

class OrderRequest extends FormRequest
{
    use ReadsQuantities;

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
            // The customer cannot change once the order exists.
            'customer_id' => [$this->route('order') ? 'sometimes' : 'required', 'integer', 'exists:customers,id'],
            'delivery_date' => ['required', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:500'],
            'items' => ['required', 'array', 'min:1', 'max:10'],
            ...$this->quantityRules('items.*.'),
            'items.*.rate' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            // Off the rate, per kg / per piece.
            'items.*.discount' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            // Broiler: the kg the customer gets for a maund on this order.
            'items.*.kg_per_maund' => ['nullable', ...Unit::deliveryKgRules()],
        ];
    }

    /**
     * The order lines with quantities in kg / pieces.
     *
     * @return list<array{poultry_type: PoultryType, quantity: float, rate: float|null, discount: float|null, kg_per_maund: float|null}>
     */
    public function items(): array
    {
        $items = [];

        foreach ($this->validated('items') as $row) {
            $items[] = [
                'poultry_type' => PoultryType::from((string) $row['poultry_type']),
                'quantity' => $this->baseQuantity($row),
                'rate' => isset($row['rate']) && $row['rate'] !== '' ? (float) $row['rate'] : null,
                // Sent but empty = no discount. Not sent at all = the customer's usual discount.
                'discount' => array_key_exists('discount', $row) ? (float) ($row['discount'] ?? 0) : null,
                // Empty or not sent = what the order had, or the customer's usual one.
                'kg_per_maund' => isset($row['kg_per_maund']) ? (float) $row['kg_per_maund'] : null,
            ];
        }

        return $items;
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'customer_id' => __('customer'),
            'items.*.poultry_type' => __('type'),
            'items.*.quantity' => __('quantity'),
            'items.*.rate' => __('rate'),
            'items.*.discount' => __('discount'),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['items.required' => __('Add at least one item to the order.')];
    }
}
