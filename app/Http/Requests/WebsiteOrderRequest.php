<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Http\Requests\Concerns\ReadsQuantities;
use App\Http\Requests\Concerns\ReadsWebsitePhone;
use Illuminate\Foundation\Http\FormRequest;

/**
 * An order typed by a visitor on the public website. It carries no rate or
 * discount: the office's own rates are used.
 */
class WebsiteOrderRequest extends FormRequest
{
    use ReadsQuantities, ReadsWebsitePhone;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $rules = $this->quantityRules('items.*.');
        $rules['items.*.poultry_type'][] = 'distinct';

        return [
            'phone' => $this->phoneRules(),
            'delivery_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:+90 days'],
            'items' => ['required', 'array', 'min:1', 'max:3'],
            ...$rules,
        ];
    }

    /**
     * The order lines with quantities in kg / pieces.
     *
     * @return list<array{poultry_type: PoultryType, quantity: float}>
     */
    public function items(): array
    {
        return array_map(fn (array $row) => [
            'poultry_type' => PoultryType::from((string) $row['poultry_type']),
            'quantity' => $this->baseQuantity($row),
        ], array_values($this->validated('items')));
    }
}
