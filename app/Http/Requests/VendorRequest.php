<?php

namespace App\Http\Requests;

use App\Models\Vendor;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class VendorRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'phone' => PhoneNumber::normalize($this->string('phone')->toString()) ?? $this->input('phone'),
            'is_active' => $this->boolean('is_active'),
            'kind' => $this->input('kind') ?: 'vendor',
            'opening_balance' => $this->input('opening_balance') ?: 0,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        /** @var Vendor|null $vendor */
        $vendor = $this->route('vendor');

        return [
            'name' => ['required', 'string', 'max:255'],
            'kind' => ['nullable', Rule::in(['vendor', 'broker'])],
            'opening_balance' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'contact_person' => ['nullable', 'string', 'max:255'],
            'phone' => [
                'required',
                'string',
                'regex:/^\d{10,15}$/',
                Rule::unique('vendors', 'phone')->ignore($vendor?->id),
            ],
            'location' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'phone.regex' => __('Enter a valid phone number, e.g. 0300 1234567 or +92 300 1234567.'),
            'phone.unique' => __('Another vendor already uses this phone number.'),
        ];
    }
}
