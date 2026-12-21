<?php

namespace App\Services\WhatsApp;

use App\Enums\PoultryType;
use App\Enums\Unit;

/**
 * Reads a customer's order from a WhatsApp message.
 *
 * One line per poultry type (case-insensitive, extra words are fine):
 *   ORDER BROILER 5 MAUND     stored as 200 (40 per maund); the customer gets 190 kg
 *   ORDER BROILER 5           the same: broiler is dealt in maund
 *   ORDER BROILER 190 KG      still understood: kg is what the customer gets, 38 kg a maund (or their own kg), so 5 maund
 *   ORDER BREEDER 50 KG
 *   ORDER LAYER 30            pieces
 *
 * Several lines make one order. "KAL" / "TOMORROW" asks for delivery the next day.
 * Urdu digits and keywords (آرڈر, من, کل) work too.
 */
class OrderMessageParser
{
    public const MAX_QUANTITY = 100000;

    public const EXAMPLE = "ORDER BROILER 5 MAUND\nORDER BREEDER 50 KG\nORDER LAYER 30";

    private const ORDER_WORDS = '(?<!\p{L})(?:orders?|آرڈر|ارڈر|booking|chahiye|chahie|چاہیے|چاہئے)(?!\p{L})';

    private const TOMORROW_WORDS = '(?<!\p{L})(?:kal|tomorrow|کل)(?!\p{L})';

    /** Does the sender clearly say they are ordering? */
    public function mentionsOrder(?string $text): bool
    {
        return (bool) preg_match('/'.self::ORDER_WORDS.'/iu', MessageText::normalize($text));
    }

    /**
     * @param  float|null  $kgPerMaund  the kg of broiler this customer gets for a maund (null = the standard)
     *
     * @throws InvalidOrderMessage
     */
    public function parse(?string $text, ?float $kgPerMaund = null): ParsedOrder
    {
        $text = MessageText::normalize($text);

        if ($text === '') {
            throw new InvalidOrderMessage('The message was empty.');
        }

        /** @var array<string, float> $totals */
        $totals = [];

        // New lines, semicolons, "+", "&", "and", and commas that are not inside a number.
        $parts = preg_split('/[\r\n;+&]+|(?<!\d),|,(?!\d{3})|(?<!\p{L})(?:and|aur|اور)(?!\p{L})/iu', $text) ?: [];

        foreach ($parts as $part) {
            $type = MessageText::type($part);
            $quantity = MessageText::firstNumber(MessageText::withoutType($part));

            if ($type === null && $quantity === null) {
                continue; // greeting, name, thanks ...
            }

            if ($type === null) {
                // A number with a weight unit but no type: we cannot guess what they want.
                if (preg_match('/(?<!\p{L})(?:kg|kilo|kgs)(?!\p{L})|'.MessageText::MAUND.'/iu', $part) || $this->mentionsOrder($part)) {
                    throw new InvalidOrderMessage('Please say what you need: BROILER, BREEDER or LAYER.');
                }

                continue; // a phone number, a time, an address ...
            }

            if ($quantity === null) {
                throw new InvalidOrderMessage("How much {$type->label()} do you need?");
            }

            $unit = $this->unit($part, $type);
            $base = $type->soldToBase($quantity, $unit, $kgPerMaund);

            if ($base <= 0 || $base > self::MAX_QUANTITY) {
                throw new InvalidOrderMessage(sprintf('The quantity %s does not look right.', $quantity));
            }

            $totals[$type->value] = ($totals[$type->value] ?? 0) + $base;
        }

        if ($totals === []) {
            throw new InvalidOrderMessage("No order found. Send it like:\n".self::EXAMPLE);
        }

        $items = [];

        foreach ($totals as $type => $quantity) {
            $items[] = ['poultry_type' => PoultryType::from($type), 'quantity' => round($quantity, 2)];
        }

        return new ParsedOrder($items, (bool) preg_match('/'.self::TOMORROW_WORDS.'/iu', $text));
    }

    /**
     * @throws InvalidOrderMessage
     */
    private function unit(string $part, PoultryType $type): Unit
    {
        $unit = match (true) {
            (bool) preg_match('/'.MessageText::MAUND.'/iu', $part) => Unit::Maund,
            (bool) preg_match('/(?<!\p{L})(?:kg|kgs|kilo|کلو)(?!\p{L})|\dkg/iu', $part) => Unit::Kg,
            default => $type->tradeUnit(),
        };

        if (! $type->allows($unit)) {
            throw new InvalidOrderMessage("{$type->label()} is ordered in {$type->tradeUnit()->short()}.");
        }

        return $unit;
    }
}
