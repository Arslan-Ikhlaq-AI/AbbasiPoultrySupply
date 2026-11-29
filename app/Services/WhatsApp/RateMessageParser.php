<?php

namespace App\Services\WhatsApp;

use Illuminate\Support\Str;

/**
 * Reads a vendor's daily rate from a WhatsApp message.
 *
 * Format (case-insensitive, extra spaces/colons are fine):
 *   RATE 520
 *   RATE 518.50 QTY 1200
 *   RATE: Rs 520, QTY: 1,500, NOTE ready after 4pm
 *   ریٹ ۵۲۰                  (Urdu keyword and digits also work)
 */
class RateMessageParser
{
    public const MIN_RATE = 1;

    public const MAX_RATE = 100000;

    private const NUMBER = '(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?';

    /**
     * @throws InvalidRateMessage
     */
    public function parse(?string $text): ParsedRate
    {
        $text = $this->toLatinDigits(trim((string) $text));

        if ($text === '') {
            throw new InvalidRateMessage('The message was empty.');
        }

        $keyword = '(?<!\p{L})(?:rate|ریٹ)(?!\p{L})';
        $separator = '\s*(?:is\s+|[:=\-]\s*)?';
        $currency = '(?:rs\.?\s*)?';

        if (! preg_match('/'.$keyword.$separator.$currency.self::NUMBER.'/iu', $text, $m)) {
            throw new InvalidRateMessage('No rate found. Send it like: RATE 520');
        }

        $rate = (float) (str_replace(',', '', $m[1]).(($m[2] ?? '') !== '' ? '.'.$m[2] : ''));

        if ($rate < self::MIN_RATE || $rate > self::MAX_RATE) {
            throw new InvalidRateMessage(sprintf('Rate %s is outside the allowed range.', $rate));
        }

        $quantity = null;

        if (preg_match('/(?<!\p{L})(?:qty|quantity)(?!\p{L})'.$separator.'(\d{1,3}(?:,\d{3})+|\d+)/iu', $text, $q)) {
            $quantity = (int) str_replace(',', '', $q[1]);
        }

        $note = null;

        if (preg_match('/(?<!\p{L})note(?!\p{L})\s*[:=\-]?\s*(.+)$/isu', $text, $n)) {
            $note = Str::limit(trim($n[1]), 500, '') ?: null;
        }

        return new ParsedRate($rate, $quantity, $note);
    }

    /** Urdu (Extended Arabic-Indic) and Arabic-Indic digits -> 0-9. */
    private function toLatinDigits(string $text): string
    {
        $map = [];

        foreach (['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as $i => $digit) {
            $map[$digit] = (string) $i;
        }

        foreach (['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as $i => $digit) {
            $map[$digit] = (string) $i;
        }

        return strtr($text, $map);
    }
}
