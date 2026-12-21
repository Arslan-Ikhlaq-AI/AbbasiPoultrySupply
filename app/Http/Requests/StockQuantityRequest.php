<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Http\Requests\Concerns\ReadsQuantities;
use Illuminate\Foundation\Http\FormRequest;

/**
 * "This much of this type": collecting a pickup, returning stock, recording a loss.
 */
class StockQuantityRequest extends FormRequest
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
            ...$this->quantityRules(),
            // Collecting: the vendor is paid only for what is delivered. Left out = as planned.
            'on_guarantee' => ['sometimes', 'boolean'],
            'trip_id' => ['nullable', 'integer', 'exists:trips,id'],
            'note' => ['nullable', 'string', 'max:500'],
            'reason' => ['nullable', 'string', 'max:500'],
        ];
    }

    public function poultryType(): PoultryType
    {
        return PoultryType::from((string) $this->validated('poultry_type'));
    }

    public function quantity(): float
    {
        return $this->baseQuantity($this->validated());
    }

    public function onGuarantee(): ?bool
    {
        return $this->has('on_guarantee') ? $this->boolean('on_guarantee') : null;
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['poultry_type' => __('type'), 'trip_id' => __('driver')];
    }
}
