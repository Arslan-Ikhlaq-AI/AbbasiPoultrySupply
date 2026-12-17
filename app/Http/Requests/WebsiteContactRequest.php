<?php

namespace App\Http\Requests;

use App\Enums\ContactTopic;
use App\Http\Requests\Concerns\ReadsWebsitePhone;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** A message typed into the contact form on the public website. */
class WebsiteContactRequest extends FormRequest
{
    use ReadsWebsitePhone;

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
            'name' => ['required', 'string', 'max:100'],
            'phone' => $this->phoneRules(),
            'topic' => ['required', Rule::enum(ContactTopic::class)],
            'message' => ['required', 'string', 'max:2000'],
        ];
    }
}
