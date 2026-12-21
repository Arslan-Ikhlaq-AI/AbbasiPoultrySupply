<?php

namespace App\Http\Requests;

/**
 * Stock returned or lost: "this much of this type", or the kg on the scale.
 */
class WeighedStockRequest extends StockQuantityRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'quantity' => ['required_without:weight', 'nullable', 'numeric', 'gt:0', 'max:1000000'],
            // Instead of quantity: the kg on the scale when it came off a vehicle (38 kg is a maund of broiler).
            'weight' => ['nullable', 'numeric', 'gt:0', 'max:1000000'],
        ];
    }

    public function quantity(): float
    {
        $weight = $this->validated('weight');

        return $weight !== null
            ? $this->poultryType()->fromDeliveryWeight((float) $weight)
            : parent::quantity();
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [...parent::attributes(), 'weight' => __('quantity')];
    }
}
