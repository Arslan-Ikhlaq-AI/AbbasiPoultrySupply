<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Requests\Concerns\ReadsQuantities;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Finishing a pickup taken on guarantee: what was delivered, kept, died and went back, and what we agreed to pay. */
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
            // Left out or empty = all that is left of what was collected.
            'delivered' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'delivered_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            // Empty = nothing.
            'warehouse' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'warehouse_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            'died' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'died_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            'given_back' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'given_back_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            // Office only. Empty = quantity x rate; left out = as it was.
            'amount' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
        ];
    }

    public function delivered(): ?float
    {
        return $this->validated('delivered') === null ? null : $this->inBase('delivered');
    }

    public function warehouse(): float
    {
        return $this->inBase('warehouse');
    }

    /** The amount agreed with the vendor; null = quantity x rate, false = not said. */
    public function amount(): float|false|null
    {
        if (! $this->has('amount')) {
            return false;
        }

        return $this->validated('amount') === null ? null : (float) $this->validated('amount');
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
        return ['poultry_type' => __('type'), 'delivered' => __('quantity'), 'warehouse' => __('quantity'), 'died' => __('quantity'), 'given_back' => __('quantity'), 'amount' => __('amount')];
    }
}
