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
     * One maund of broiler is normally 38 kg when it is handed to the customer:
     * 2 kg of every maund is the standard weight loss on the way. A customer can
     * have another weight (37, 37.5, 39...), and so can one order. They still pay
     * for the full maund (see PoultryType::deliveryWeight).
     */
    public const DELIVERY_KG_PER_MAUND = 38;

    /** What may be set for a customer or an order: never more than was bought. */
    public const MIN_DELIVERY_KG_PER_MAUND = 30;

    public const MAX_DELIVERY_KG_PER_MAUND = self::KG_PER_MAUND;

    /**
     * Rules for the kg a customer gets for a maund, on the customer or on an order.
     *
     * @return list<string>
     */
    public static function deliveryKgRules(): array
    {
        return ['numeric', 'decimal:0,2', 'min:'.self::MIN_DELIVERY_KG_PER_MAUND, 'max:'.self::MAX_DELIVERY_KG_PER_MAUND];
    }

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

    /** Under a type's name at the top of a column. */
    public function heading(): string
    {
        return match ($this) {
            self::Kg => 'Kg',
            self::Maund => 'Maund',
            self::Piece => 'Pieces',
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
