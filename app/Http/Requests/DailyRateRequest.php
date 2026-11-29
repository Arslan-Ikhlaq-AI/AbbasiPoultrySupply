<?php

namespace App\Http\Requests;

use App\Services\WhatsApp\RateMessageParser;
use Illuminate\Foundation\Http\FormRequest;

class DailyRateRequest extends FormRequest
{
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
            'rate_date' => ['required', 'date_format:Y-m-d'],
            'rate' => ['required', 'numeric', 'min:'.RateMessageParser::MIN_RATE, 'max:'.RateMessageParser::MAX_RATE],
            'quantity' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'vendor_id' => 'vendor',
            'rate_date' => 'date',
        ];
    }
}
