<?php

namespace App\Support;

/**
 * Phone numbers are stored as digits with the country code (923001234567),
 * which is exactly how WhatsApp identifies senders.
 */
class PhoneNumber
{
    /**
     * "0300-1234567", "+92 300 1234567", "0092 3001234567" -> "923001234567".
     * Returns null when the input cannot be a phone number.
     */
    public static function normalize(?string $raw, ?string $countryCode = null): ?string
    {
        $countryCode ??= (string) config('services.whatsapp.default_country_code', '92');
        $digits = preg_replace('/\D+/', '', (string) $raw) ?? '';

        if ($digits === '') {
            return null;
        }

        if (str_starts_with($digits, '00')) {
            $digits = substr($digits, 2);
        } elseif (str_starts_with($digits, '0')) {
            $digits = $countryCode.substr($digits, 1);
        } elseif (strlen($digits) <= 10) {
            // Local number typed without its leading 0, e.g. 3001234567.
            $digits = $countryCode.$digits;
        }

        $length = strlen($digits);

        return $length >= 10 && $length <= 15 ? $digits : null;
    }

    /** "923001234567" -> "+92 300 1234567" */
    public static function display(string $digits): string
    {
        if ($digits === '') {
            return __('Number hidden');
        }

        if (str_starts_with($digits, '92') && strlen($digits) === 12) {
            return '+92 '.substr($digits, 2, 3).' '.substr($digits, 5);
        }

        return '+'.$digits;
    }
}
