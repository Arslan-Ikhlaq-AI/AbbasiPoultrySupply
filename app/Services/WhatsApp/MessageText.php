<?php

namespace App\Services\WhatsApp;

use App\Enums\PoultryType;

/**
 * Small helpers shared by the rate and order parsers.
 */
final class MessageText
{
    /** A number like 520, 518.50 or 1,250. */
    public const NUMBER = '(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?';

    /** Words that mean "maund" (40 kg). */
    public const MAUND = '(?<!\p{L})(?:maunds?|mann|man|mun|mn|من)(?!\p{L})';

    private const TYPES = [
        'broiler' => 'broilers?|brolier|boiler|برائلر|بوائلر',
        'breeder' => 'breeders?|breader|brieder|بریڈر|بریدر',
        // Layer was once called "piece", so the old word still means layer.
        'layer' => 'layers?|لیئر|لیر|pieces?|pcs|pc|پیس',
    ];

    /** Urdu (Extended Arabic-Indic) and Arabic-Indic digits -> 0-9. */
    public static function normalize(?string $text): string
    {
        $map = [];

        foreach (['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as $i => $digit) {
            $map[$digit] = (string) $i;
        }

        foreach (['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as $i => $digit) {
            $map[$digit] = (string) $i;
        }

        return strtr(trim((string) $text), $map);
    }

    /** Which poultry type a piece of text talks about, if any. */
    public static function type(string $text): ?PoultryType
    {
        foreach (self::TYPES as $value => $words) {
            if (preg_match('/(?<!\p{L})(?:'.$words.')(?!\p{L})/iu', $text)) {
                return PoultryType::from($value);
            }
        }

        return null;
    }

    /** The text with the poultry type words taken out. */
    public static function withoutType(string $text): string
    {
        return (string) preg_replace('/(?<!\p{L})(?:'.implode('|', self::TYPES).')(?!\p{L})/iu', ' ', $text);
    }

    /** The first number in the text, or null. */
    public static function firstNumber(string $text): ?float
    {
        if (! preg_match('/'.self::NUMBER.'/u', $text, $m)) {
            return null;
        }

        return (float) (str_replace(',', '', $m[1]).(($m[2] ?? '') !== '' ? '.'.$m[2] : ''));
    }

    public static function hasDigits(?string $text): bool
    {
        return (bool) preg_match('/\d/', self::normalize($text));
    }
}
