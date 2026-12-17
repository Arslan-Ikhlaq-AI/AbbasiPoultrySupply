<?php

namespace App\Enums;

/**
 * The three things the business buys and sells:
 *   broiler  dealt in maund (40 kg) only
 *   breeder  per kg
 *   layer    per piece
 * Quantities and rates are always stored in the type's base unit (kg or pieces).
 * People type and read them in the trade unit, so 10 kg of broiler is 0.25 maund.
 */
enum PoultryType: string
{
    case Broiler = 'broiler';
    case Breeder = 'breeder';
    case Layer = 'layer';

    public function label(): string
    {
        return match ($this) {
            self::Broiler => 'Broiler',
            self::Breeder => 'Breeder',
            self::Layer => 'Layer',
        };
    }

    /** The unit quantities and rates are stored in. */
    public function baseUnit(): Unit
    {
        return $this === self::Layer ? Unit::Piece : Unit::Kg;
    }

    /** The unit people deal in, for quantities and rates: broiler in maund, breeder in kg, layer in pieces. */
    public function tradeUnit(): Unit
    {
        return $this === self::Broiler ? Unit::Maund : $this->baseUnit();
    }

    /**
     * Units the app can read for this type. The pages only offer the trade unit;
     * broiler in kg still comes in over WhatsApp and the API.
     *
     * @return list<Unit>
     */
    public function units(): array
    {
        return match ($this) {
            self::Broiler => [Unit::Maund, Unit::Kg],
            self::Breeder => [Unit::Kg],
            self::Layer => [Unit::Piece],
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

        // 4 decimals: Rs 20,805 per maund is Rs 520.125 per kg.
        return round($rate / $unit->factor(), 4);
    }

    /** A stored quantity in the trade unit: 10 kg of broiler is 0.25 maund. */
    public function toTrade(float|string|null $quantity): ?float
    {
        return $quantity === null ? null : round((float) $quantity / $this->tradeUnit()->factor(), 4);
    }

    /** A stored rate per trade unit: Rs 520 per kg of broiler is Rs 20,800 per maund. */
    public function rateToTrade(float|string|null $rate): ?float
    {
        return $rate === null ? null : round((float) $rate * $this->tradeUnit()->factor(), 2);
    }

    /** "10 maund (400 kg)", "50 kg", "25 pcs" */
    public function format(float|string|null $quantity): string
    {
        $base = $this->number((float) $quantity, 2).' '.$this->baseUnit()->short();

        if ($this->tradeUnit() === $this->baseUnit()) {
            return $base;
        }

        $trade = $this->number((float) $this->toTrade($quantity), 3).' '.$this->tradeUnit()->short();

        return (float) $quantity === 0.0 ? $trade : "{$trade} ({$base})";
    }

    /** "Rs 20,800/maund", "Rs 410/kg", "Rs 350/pc" */
    public function formatRate(float|string|null $rate): string
    {
        $unit = $this->tradeUnit() === Unit::Piece ? 'pc' : $this->tradeUnit()->value;

        return 'Rs '.$this->number((float) $this->rateToTrade($rate), 2).'/'.$unit;
    }

    /** 1500.50 -> "1,500.5" */
    private function number(float $value, int $decimals): string
    {
        return rtrim(rtrim(number_format($value, $decimals), '0'), '.');
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
