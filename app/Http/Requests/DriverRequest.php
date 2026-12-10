<?php

namespace App\Http\Requests;

use App\Models\Driver;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class DriverRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'phone' => PhoneNumber::normalize($this->string('phone')->toString()) ?? $this->input('phone'),
            'is_active' => $this->has('is_active') ? $this->boolean('is_active') : true,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        /** @var Driver|null $driver */
        $driver = $this->route('driver');

        return [
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'regex:/^\d{10,15}$/', Rule::unique('drivers', 'phone')->ignore($driver?->id)],
            'license_number' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['boolean'],
            // Optional login for the mobile app.
            // A new login needs both; an existing one can change either.
            'login_email' => [
                $driver?->user_id ? 'nullable' : 'required_with:login_password', 'nullable', 'email', 'max:255',
                Rule::unique('users', 'email')->ignore($driver?->user_id),
            ],
            'login_password' => [$driver?->user_id ? 'nullable' : 'required_with:login_email', 'nullable', 'string', Password::defaults()],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'phone.regex' => __('Enter a valid phone number, e.g. 0300 1234567.'),
            'phone.unique' => __('Another driver already uses this phone number.'),
            'login_email.unique' => __('This email is already used by another login.'),
            'login_email.required_with' => __('Enter the email for the login too.'),
            'login_password.required_with' => __('Enter a password for the login too.'),
        ];
    }
}
