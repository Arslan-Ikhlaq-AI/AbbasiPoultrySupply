<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Requests\Concerns\ReadsQuantities;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class BulkPurchaseRequest extends FormRequest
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
            'vendor_id' => ['required', 'integer', 'exists:vendors,id'],
            'purchase_date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            // What the vendor is paid for, and (when some died or went missing
            // on the way) what reached the warehouse. Both in the same unit.
            ...$this->quantityRules(),
            'received_quantity' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'received_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            'rate' => ['required', 'numeric', 'gt:0', 'max:4000000'],
            'rate_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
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

    /** What reached the warehouse in kg / pieces, or null when all of it did. */
    public function received(): ?float
    {
        $value = $this->validated('received_quantity');

        return $value === null || $value === '' ? null : $this->baseQuantity($this->validated(), 'received_quantity', 'received_unit');
    }

    public function rate(): float
    {
        return $this->baseRate($this->validated());
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['vendor_id' => __('vendor'), 'purchase_date' => __('date'), 'poultry_type' => __('type'), 'received_quantity' => __('quantity that arrived')];
    }

    /**
     * What arrived cannot be more than what was bought (compared in kg / pieces,
     * as either can be typed in maund).
     *
     * @return array<int, Closure>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                // Read the input directly: validated() here would run the validation again.
                $input = $this->only(['poultry_type', 'quantity', 'unit', 'received_quantity', 'received_unit']);

                if ($validator->errors()->isNotEmpty() || ($input['received_quantity'] ?? null) === null || $input['received_quantity'] === '') {
                    return;
                }

                $bought = $this->baseQuantity($input);
                $received = $this->baseQuantity($input, 'received_quantity', 'received_unit');

                if ($received > $bought + 0.001) {
                    $validator->errors()->add('received_quantity', __('What arrived cannot be more than what was bought.'));
                }
            },
        ];
    }
}
