<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Http\Requests\Concerns\ReadsQuantities;
use App\Models\DailyRate;
use App\Services\WhatsApp\RateMessageParser;
use App\Support\Farm;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DailyRateRequest extends FormRequest
{
    use ReadsQuantities;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        // Older forms and API clients that do not send a type mean broiler.
        $this->mergeIfMissing(['poultry_type' => PoultryType::Broiler->value]);

        if ($this->filled('farm_phone')) {
            $this->merge(['farm_phone' => PhoneNumber::normalize($this->string('farm_phone')->toString()) ?? $this->input('farm_phone')]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'vendor_id' => ['required', 'integer', 'exists:vendors,id'],
            'rate_date' => ['required', 'date_format:Y-m-d'],
            // The day we buy at this rate; left out, it is the day after the rate date.
            'settlement_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:rate_date'],
            'poultry_type' => ['required', Rule::enum(PoultryType::class)],
            // The rate being changed, removed if it moves to another settlement day.
            'replacing_id' => ['nullable', 'integer', 'exists:daily_rates,id'],
            'rate' => ['required', 'numeric', 'min:'.RateMessageParser::MIN_RATE, 'max:'.(RateMessageParser::MAX_RATE * Unit::KG_PER_MAUND)],
            // Broiler may be typed per maund (40 kg); it is stored per kg.
            'rate_unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits()],
            'quantity' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'note' => ['nullable', 'string', 'max:500'],
            // Where the birds are collected (the vendor or broker tells us).
            'farm_name' => ['nullable', 'string', 'max:120'],
            'farm_address' => ['nullable', 'string', 'max:255'],
            'farm_phone' => ['nullable', 'string', 'regex:/^\d{10,15}$/'],
        ];
    }

    /**
     * The farm, or null when the request does not mention one (older API
     * clients), so a saved farm is kept.
     */
    public function farm(): ?Farm
    {
        if (! $this->hasAny(['farm_name', 'farm_address', 'farm_phone'])) {
            return null;
        }

        $data = $this->validated();

        return Farm::from($data['farm_name'] ?? null, $data['farm_address'] ?? null, $data['farm_phone'] ?? null);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'farm_phone.regex' => __('Enter a valid phone number, e.g. 0300 1234567 or +92 300 1234567.'),
        ];
    }

    /** The settlement day asked for, or the day after the rate date. */
    public function settlementDate(): string
    {
        return $this->validated('settlement_date') ?: DailyRate::defaultSettlementDate((string) $this->validated('rate_date'));
    }

    public function poultryType(): PoultryType
    {
        return PoultryType::from((string) $this->validated('poultry_type'));
    }

    /** The rate per kg (per piece for layer). */
    public function rate(): float
    {
        return $this->baseRate($this->validated());
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'vendor_id' => __('vendor'),
            'rate_date' => __('rate date'),
            'settlement_date' => __('settlement date'),
            'farm_name' => __('farm name'),
            'farm_address' => __('farm address'),
            'farm_phone' => __('farm contact number'),
        ];
    }
}
