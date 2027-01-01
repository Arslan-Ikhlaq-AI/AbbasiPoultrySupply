<?php

namespace App\Http\Requests;

use App\Enums\Unit;
use App\Models\Customer;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class CustomerRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        // Broiler is dealt in maund, so a discount sent per kg is kept per maund.
        if (is_numeric($this->input('broiler_discount')) && ($this->input('broiler_discount_unit') ?: 'kg') === 'kg') {
            $this->merge([
                'broiler_discount' => round((float) $this->input('broiler_discount') * Customer::KG_PER_MAUND, 2),
                'broiler_discount_unit' => 'maund',
            ]);
        }

        $this->merge([
            'phone' => PhoneNumber::normalize($this->string('phone')->toString()) ?? $this->input('phone'),
            'is_active' => $this->has('is_active') ? $this->boolean('is_active') : true,
            'opening_balance' => $this->input('opening_balance') ?: 0,
            'credit_limit' => $this->filled('credit_limit') ? $this->input('credit_limit') : null,
            ...($this->has('usual_driver_id') ? ['usual_driver_id' => $this->input('usual_driver_id') ?: null] : []),
            // An empty discount box means no discount.
            'broiler_discount' => $this->input('broiler_discount') ?: 0,
            'broiler_discount_unit' => $this->input('broiler_discount_unit') ?: 'maund',
            'breeder_discount' => $this->input('breeder_discount') ?: 0,
            'breeder_discount_unit' => $this->input('breeder_discount_unit') ?: 'kg',
            'layer_discount' => $this->input('layer_discount') ?: 0,
            // Left empty = the standard. Not sent at all = keep what the customer has.
            ...($this->has('broiler_kg_per_maund') ? ['broiler_kg_per_maund' => $this->input('broiler_kg_per_maund') ?: Unit::DELIVERY_KG_PER_MAUND] : []),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        /** @var Customer|null $customer */
        $customer = $this->route('customer');

        return [
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'regex:/^\d{10,15}$/', Rule::unique('customers', 'phone')->ignore($customer?->id)],
            'contact_person' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:500'],
            'area' => ['nullable', 'string', 'max:255'],
            // Place on the delivery route, 1 = first. Empty = not on it; left out = keep the place.
            'route_position' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'opening_balance' => ['numeric', 'min:0', 'max:999999999'],
            'credit_limit' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            // The driver who normally delivers here: new orders go on their trip by themselves.
            'usual_driver_id' => ['nullable', 'integer', 'exists:drivers,id'],
            'is_active' => ['boolean'],
            // A random customer, who bought from a driver on the way. Left out = keep it.
            'is_random' => ['sometimes', 'boolean'],
            'broiler_discount' => ['numeric', 'min:0', 'max:100000'],
            'broiler_discount_unit' => [Rule::in(['kg', 'maund'])],
            'breeder_discount' => ['numeric', 'min:0', 'max:100000'],
            'breeder_discount_unit' => [Rule::in(['kg', 'maund'])],
            'layer_discount' => ['numeric', 'min:0', 'max:100000'],
            // The kg of broiler they get for a maund (we buy 40): fills in on their orders.
            'broiler_kg_per_maund' => ['sometimes', ...Unit::deliveryKgRules()],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'phone.regex' => __('Enter a valid phone number, e.g. 0300 1234567 or +92 300 1234567.'),
            'phone.unique' => __('Another customer already uses this phone number.'),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'broiler_discount' => __('broiler discount'),
            'breeder_discount' => __('breeder discount'),
            'layer_discount' => __('layer discount'),
            'broiler_kg_per_maund' => __('kg per maund'),
        ];
    }
}
