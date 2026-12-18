<?php

namespace App\Enums;

enum Unit: string
{
    case Kg = 'kg';
    case Maund = 'maund';
    case Piece = 'piece';

    /** One maund is 40 kg when it is bought, and in everything that is stored. */
    public const KG_PER_MAUND = 40;

    /**
     * One maund of broiler is 38 kg when it is handed to the customer: 2 kg of
     * every maund is the standard weight loss on the way. The customer still
     * pays for the full maund (see PoultryType::deliveryWeight).
     */
    public const DELIVERY_KG_PER_MAUND = 38;

    /** How many base units one of this unit is. */
    public function factor(): float
    {
        return $this === self::Maund ? self::KG_PER_MAUND : 1;
    }

    public function short(): string
    {
        return match ($this) {
            self::Kg => 'kg',
            self::Maund => 'maund',
            self::Piece => 'pcs',
        };
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
