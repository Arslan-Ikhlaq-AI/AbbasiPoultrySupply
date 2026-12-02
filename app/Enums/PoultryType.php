<?php

namespace App\Enums;

/**
 * The three things the business buys and sells.
 * Quantities are always stored in the type's base unit (kg or pieces).
 */
enum PoultryType: string
{
    case Broiler = 'broiler';
    case Layer = 'layer';
    case Piece = 'piece';

    public function label(): string
    {
        return match ($this) {
            self::Broiler => 'Broiler',
            self::Layer => 'Layer',
            self::Piece => 'Piece',
        };
    }

    /** The unit quantities and rates are stored in. */
    public function baseUnit(): Unit
    {
        return $this === self::Piece ? Unit::Piece : Unit::Kg;
    }

    /**
     * Units a person may type for this type.
     *
     * @return list<Unit>
     */
    public function units(): array
    {
        return match ($this) {
            self::Broiler => [Unit::Kg, Unit::Maund],
            self::Layer => [Unit::Kg],
            self::Piece => [Unit::Piece],
        };
    }

    public function allows(Unit $unit): bool
    {
        return in_array($unit, $this->units(), true);
    }

    /** A quantity typed in $unit, converted to the base unit. */
    public function toBase(float $quantity, ?Unit $unit = null): float
    {
        $unit ??= $this->baseUnit();

        return round($quantity * $unit->factor(), 2);
    }

    /** A rate quoted per $unit, converted to a rate per base unit. */
    public function rateToBase(float $rate, ?Unit $unit = null): float
    {
        $unit ??= $this->baseUnit();

        return round($rate / $unit->factor(), 2);
    }

    /** "400 kg", "25 pcs" */
    public function format(float|string|null $quantity): string
    {
        $value = rtrim(rtrim(number_format((float) $quantity, 2), '0'), '.');

        return $value.' '.$this->baseUnit()->short();
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
