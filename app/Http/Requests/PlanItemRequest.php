<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Http\Requests\Concerns\ReadsQuantities;
use Illuminate\Foundation\Http\FormRequest;

class PlanItemRequest extends FormRequest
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
        $creating = $this->route('item') === null;

        return [
            'plan_date' => [$creating && ! $this->route('date') ? 'required' : 'nullable', 'date_format:Y-m-d'],
            'vendor_id' => [$creating ? 'required' : 'sometimes', 'integer', 'exists:vendors,id'],
            ...$this->quantityRules(),
            // Rs per kg / per piece. Empty = use the vendor's rate for the day.
            'rate' => ['nullable', 'numeric', 'gt:0', 'max:100000'],
            // The vendor is paid only for what is delivered. Left out = no (or unchanged).
            'on_guarantee' => ['sometimes', 'boolean'],
            'trip_id' => ['nullable', 'integer', 'exists:trips,id'],
            'note' => ['nullable', 'string', 'max:500'],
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

    public function rate(): ?float
    {
        $rate = $this->validated('rate');

        return $rate === null || $rate === '' ? null : (float) $rate;
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['vendor_id' => __('vendor'), 'trip_id' => __('driver'), 'poultry_type' => __('type')];
    }
}
