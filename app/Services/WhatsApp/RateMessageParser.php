<?php

namespace App\Services\WhatsApp;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Support\Farm;
use Illuminate\Support\Str;

/**
 * Reads a vendor's daily rates from a WhatsApp message.
 *
 * One template per poultry type (case-insensitive, extra words are fine):
 *   BROILER 20800 MAUND      Rs per maund (40 kg), stored as Rs 520/kg
 *   BROILER 20800            the same: no broiler costs that much per kg
 *   BROILER 520              Rs per kg
 *   BREEDER 410              Rs per kg
 *   LAYER 350                Rs per piece (the old "PIECE 350" still works)
 *
 * Several types can be sent in one message, one per line. Optional extras:
 *   BROILER 520 QTY 1500 NOTE ready after 4pm
 *
 * And where to collect the birds, one per line (for every rate in the message):
 *   FARM Al-Noor Poultry Farm
 *   ADDRESS Kot Abdul Malik, Sheikhupura Road
 *   CONTACT 0300 1234567
 *
 * The older "RATE 520" (no type) still works and means broiler per kg.
 * Urdu keywords and digits work too: ریٹ ۵۲۰
 */
class RateMessageParser
{
    public const MIN_RATE = 1;

    public const MAX_RATE = 100000;

    /** No farm sells broiler above this per kg, so a bigger number is a per-maund rate. */
    private const BROILER_MAUND_ABOVE = 3000;

    private const EXAMPLE = 'BROILER 20800 MAUND, BREEDER 410 or LAYER 350 (RATE 520 also works)';

    /** Words a farm line starts with, in English, Roman Urdu and Urdu. */
    private const FARM_WORDS = [
        'name' => 'farm\s*name|farm|فارم(?:\s*کا\s*نام)?',
        'address' => 'farm\s*address|address|addr|location|pata|پتہ|پتا|ایڈریس',
        'phone' => 'farm\s*(?:contact|phone|number)|contact|phone|mobile|cell|number|رابطہ|فون|نمبر',
    ];

    /**
     * The first rate in the message.
     *
     * @throws InvalidRateMessage
     */
    public function parse(?string $text): ParsedRate
    {
        return $this->parseAll($text)[0];
    }

    /**
     * Every rate in the message, at most one per poultry type.
     *
     * @return non-empty-list<ParsedRate>
     *
     * @throws InvalidRateMessage
     */
    public function parseAll(?string $text): array
    {
        $text = MessageText::normalize($text);

        if ($text === '') {
            throw new InvalidRateMessage('The message was empty.');
        }

        // The farm lines come out first, so a phone or house number is never read as a rate.
        [$farm, $text] = $this->farm($text);

        $note = null;

        if (preg_match('/(?<!\p{L})note(?!\p{L})\s*[:=\-]?\s*(.+)$/isu', $text, $n)) {
            $note = Str::limit(trim($n[1]), 500, '') ?: null;
            $text = trim(substr($text, 0, (int) strpos($text, $n[0])));
        }

        /** @var array<string, array{rate: float, quantity: int|null}> $found */
        $found = [];

        foreach (preg_split('/[\r\n;]+/u', $text) ?: [] as $line) {
            $type = MessageText::type($line);
            $rate = $type ? $this->typedRate($line, $type) : $this->legacyRate($line);

            if ($rate === null) {
                continue;
            }

            $type ??= PoultryType::Broiler;

            if ($type === PoultryType::Broiler && $rate > self::BROILER_MAUND_ABOVE) {
                $rate = $type->rateToBase($rate, Unit::Maund);
            }

            if ($rate < self::MIN_RATE || $rate > self::MAX_RATE) {
                throw new InvalidRateMessage(sprintf('Rate %s is outside the allowed range.', $rate));
            }

            $found[$type->value] = ['rate' => $rate, 'quantity' => $this->quantity($line)];
        }

        if ($found === []) {
            throw new InvalidRateMessage('No rate found. Send it like: '.self::EXAMPLE);
        }

        // "RATE 520" on one line and "QTY 800" on another: the quantity belongs to the only rate.
        $shared = count($found) === 1 ? $this->quantity($text) : null;
        $rates = [];

        foreach ($found as $type => $row) {
            $rates[] = new ParsedRate($row['rate'], $row['quantity'] ?? $shared, $note, PoultryType::from($type), $farm);
        }

        return $rates;
    }

    /**
     * "FARM ...", "ADDRESS ..." and "CONTACT ..." lines, and the text without them.
     *
     * @return array{0: Farm|null, 1: string}
     */
    private function farm(string $text): array
    {
        $found = [];
        $rest = [];

        foreach (preg_split('/\R/u', $text) ?: [] as $line) {
            foreach (self::FARM_WORDS as $field => $words) {
                if (! isset($found[$field]) && preg_match('/^\s*(?:'.$words.')(?!\p{L})\s*[:=\-]?\s*(.+)$/iu', $line, $m)) {
                    $found[$field] = $m[1];

                    continue 2;
                }
            }

            $rest[] = $line;
        }

        $farm = $found === [] ? null : Farm::from($found['name'] ?? null, $found['address'] ?? null, $found['phone'] ?? null);

        return [$farm, trim(implode("\n", $rest))];
    }

    /** "BROILER 520", "Breeder rate: Rs 410/kg", "BROILER 20800 MAUND" -> rate per base unit. */
    private function typedRate(string $line, PoultryType $type): ?float
    {
        $perMaund = $type === PoultryType::Broiler
            && preg_match('/'.MessageText::MAUND.'|(?<!\d)40\s*kg/iu', $line);

        $rest = MessageText::withoutType($line);
        $rest = (string) preg_replace('/(?<!\p{L})(?:qty|quantity)(?!\p{L})\s*[:=\-]?\s*[\d,]+/iu', ' ', $rest);
        $rest = (string) preg_replace('/(?<!\d)40\s*kg/iu', ' ', $rest);

        $rate = MessageText::firstNumber($rest);

        if ($rate === null) {
            return null;
        }

        return $perMaund ? $type->rateToBase($rate, Unit::Maund) : $rate;
    }

    /** The original format without a type: "RATE 520", "ریٹ ۵۲۰", "Today rate is 515". */
    private function legacyRate(string $line): ?float
    {
        $keyword = '(?<!\p{L})(?:rate|ریٹ)(?!\p{L})';
        $separator = '\s*(?:is\s+|[:=\-]\s*)?';
        $currency = '(?:rs\.?\s*)?';

        if (! preg_match('/'.$keyword.$separator.$currency.MessageText::NUMBER.'/iu', $line, $m)) {
            return null;
        }

        return (float) (str_replace(',', '', $m[1]).(($m[2] ?? '') !== '' ? '.'.$m[2] : ''));
    }

    private function quantity(string $text): ?int
    {
        if (preg_match('/(?<!\p{L})(?:qty|quantity)(?!\p{L})\s*(?:is\s+|[:=\-]\s*)?(\d{1,3}(?:,\d{3})+|\d+)/iu', $text, $q)) {
            return (int) str_replace(',', '', $q[1]);
        }

        return null;
    }
}
