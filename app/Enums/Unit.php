<?php

namespace App\Enums;

enum Unit: string
{
    case Kg = 'kg';
    case Maund = 'maund';
    case Piece = 'piece';

    /** One maund is 40 kg. */
    public const KG_PER_MAUND = 40;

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
