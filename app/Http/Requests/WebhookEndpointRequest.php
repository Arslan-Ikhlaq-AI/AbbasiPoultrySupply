<?php

namespace App\Http\Requests;

use App\Enums\WebhookEvent;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class WebhookEndpointRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge(['is_active' => $this->has('is_active') ? $this->boolean('is_active') : true]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'url' => ['required', 'url:http,https', 'max:2000'],
            // Empty = every event.
            'events' => ['nullable', 'array'],
            'events.*' => [Rule::in(array_diff(WebhookEvent::values(), [WebhookEvent::Test->value]))],
            'is_active' => ['boolean'],
        ];
    }
}
