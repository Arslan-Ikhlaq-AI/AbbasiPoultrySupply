<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Http\Requests\Concerns\ReadsQuantities;
use Illuminate\Foundation\Http\FormRequest;

/**
 * The vehicle is emptied at the warehouse: how much of each type came off it.
 * 0 is allowed (everything of that type was lost).
 */
class UnloadRequest extends FormRequest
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
            'items' => ['required', 'array', 'min:1', 'max:'.count(PoultryType::cases())],
            ...$this->quantityRules('items.*.'),
            'items.*.poultry_type' => ['required', 'distinct', 'in:'.implode(',', PoultryType::values())],
            'items.*.quantity' => ['required', 'numeric', 'min:0', 'max:1000000'],
        ];
    }

    /**
     * @return array<string, float> poultry type => kg / pieces
     */
    public function quantities(): array
    {
        $quantities = [];

        foreach ($this->validated('items') as $row) {
            $quantities[(string) $row['poultry_type']] = $this->baseQuantity($row);
        }

        return $quantities;
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['items.*.quantity' => __('quantity'), 'items.*.poultry_type' => __('type')];
    }
}
