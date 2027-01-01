<?php

namespace App\Http\Requests;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Http\Requests\Concerns\ReadsQuantities;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * A sale on the way (POST), or what a customer on the driver's list wants
 * instead of what was ordered (PUT).
 */
class DriverOrderRequest extends FormRequest
{
    use ReadsQuantities;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->filled('customer.phone')) {
            $phone = (string) $this->input('customer.phone');

            $this->merge(['customer' => [
                ...(array) $this->input('customer'),
                'phone' => PhoneNumber::normalize($phone) ?? $phone,
            ]]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1', 'max:10'],
            ...$this->quantityRules('items.*.'),
            ...($this->route('order') ? [
                // A line the order already has keeps its rate and discount.
                'items.*.id' => ['nullable', 'integer', 'distinct'],
            ] : [
                // Per kg / piece, before the discount. Empty = the day's rate.
                'items.*.rate' => ['nullable', 'numeric', 'min:0', 'max:100000'],
                'trip_id' => ['required', 'integer', 'exists:trips,id'],
                'client_ref' => ['required', 'string', 'max:64'],
                // A regular customer, or the name and number of somebody new.
                'customer_id' => ['nullable', 'integer', Rule::exists('customers', 'id')->where('is_active', true)],
                'customer' => ['required_without:customer_id', 'nullable', 'array'],
                'customer.name' => ['required_without:customer_id', 'nullable', 'string', 'max:255'],
                'customer.phone' => ['required_without:customer_id', 'nullable', 'string', 'regex:/^\d{10,15}$/'],
                'bill_amount' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
                'amount_collected' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
                'method' => ['nullable', Rule::enum(PaymentMethod::class)],
                'note' => ['nullable', 'string', 'max:500'],
            ]),
        ];
    }

    /**
     * The lines with quantities in kg / pieces, as stored.
     *
     * @return list<array{id: int|null, poultry_type: PoultryType, quantity: float, rate: float|null}>
     */
    public function items(): array
    {
        return array_map(fn (array $row): array => [
            'id' => isset($row['id']) ? (int) $row['id'] : null,
            'poultry_type' => PoultryType::from((string) $row['poultry_type']),
            'quantity' => $this->baseQuantity($row),
            'rate' => isset($row['rate']) ? (float) $row['rate'] : null,
        ], array_values($this->validated('items')));
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'customer.name' => __('name'),
            'customer.phone' => __('phone number'),
            'items.*.poultry_type' => __('type'),
            'items.*.quantity' => __('quantity'),
            'items.*.rate' => __('rate'),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'items.required' => __('Add at least one item to the order.'),
            'customer.name.required_without' => __('Enter the name of the customer.'),
            'customer.phone.required_without' => __('Enter the phone number of the customer.'),
            'customer.phone.regex' => __('Enter a valid phone number, e.g. 0300 1234567 or +92 300 1234567.'),
        ];
    }
}
