<?php

namespace App\Http\Requests;

use App\Enums\UserRole;
use App\Models\Driver;
use App\Models\User;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\Validator;

class UserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'is_active' => $this->has('is_active') ? $this->boolean('is_active') : true,
            // Only a Munshi has the switch; for anyone else it is off.
            'app_access' => $this->input('role') === UserRole::Accountant->value && $this->boolean('app_access'),
        ]);

        if ($this->filled('phone')) {
            $this->merge(['phone' => PhoneNumber::normalize($this->string('phone')->toString()) ?? $this->input('phone')]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        /** @var User|null $user */
        $user = $this->route('user');

        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user?->id)],
            // Drivers get a driver profile too, which needs their phone (they can log in with it).
            'phone' => [
                ...($this->input('role') === UserRole::Driver->value ? ['required', 'regex:/^\d{10,15}$/'] : ['nullable']),
                'string', 'max:20',
                Rule::unique('users', 'phone')->ignore($user?->id),
            ],
            'role' => ['required', Rule::enum(UserRole::class)],
            'is_active' => ['boolean'],
            'app_access' => ['boolean'],
            'password' => [$user ? 'nullable' : 'required', 'string', Password::defaults()],
        ];
    }

    /**
     * A driver login may take over a driver profile that has no login yet, but
     * not one that already belongs to someone else.
     *
     * @return array<int, \Closure>
     */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($this->input('role') !== UserRole::Driver->value || ! $this->filled('phone')) {
                return;
            }

            /** @var User|null $user */
            $user = $this->route('user');
            $taken = Driver::query()
                ->where('phone', $this->input('phone'))
                ->whereNotNull('user_id')
                ->when($user, fn ($q) => $q->where('user_id', '!=', $user->id))
                ->exists();

            if ($taken) {
                $validator->errors()->add('phone', __('Another driver already uses this phone number.'));
            }
        }];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'phone.required' => __('Enter the driver\'s phone number.'),
            'phone.regex' => __('Enter a valid phone number, e.g. 0300 1234567.'),
            'phone.unique' => __('This phone number is already used by another login.'),
        ];
    }
}
