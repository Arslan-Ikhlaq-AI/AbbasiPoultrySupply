<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Requests\Concerns\ReadsQuantities;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Finishing a pickup taken on guarantee: how much died, how much went back to the vendor. */
class GuaranteeRequest extends FormRequest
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
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            // Empty = nothing.
            'died' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'died_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            'given_back' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'given_back_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
        ];
    }

    public function died(): float
    {
        return $this->inBase('died');
    }

    public function givenBack(): float
    {
        return $this->inBase('given_back');
    }

    private function inBase(string $key): float
    {
        return $this->baseQuantity([...$this->validated(), $key => $this->validated($key) ?? 0], $key, "{$key}_unit");
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['poultry_type' => __('type'), 'died' => __('quantity'), 'given_back' => __('quantity')];
    }
}
