<?php

namespace App\Enums;

/**
 * The three things the business buys and sells:
 *   broiler  dealt in maund (40 kg) only
 *   breeder  per kg
 *   layer    per piece
 * Quantities and rates are always stored in the type's base unit (kg or pieces).
 * People type and read them in the trade unit, so 10 kg of broiler is 0.25 maund.
 *
 * Broiler loses weight between the farm and the customer. The standard is 2 kg
 * per maund: a maund is bought as 40 kg and delivered as 38 kg, and the customer
 * pays for the full maund. Some customers get another weight (37, 37.5, 39 kg):
 * it is set on the customer, kept on each order line, and given to the methods
 * here as $kgPerMaund (null = the standard). So broiler is counted in maund from start to end and
 * stored at 40 kg per maund everywhere, orders and deliveries included: stock
 * and money need no correction. Only the weight said to the customer and the
 * driver is the lighter one (deliveryWeight, formatDelivery).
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
     * Units the app can read for this type. Most pages only offer the trade unit;
     * broiler in kg comes in from stock counts and losses, WhatsApp and the API.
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

    /** Whether a maund of this type is lighter when delivered than when bought. */
    public function losesWeight(): bool
    {
        return $this === self::Broiler;
    }

    /**
     * What the customer gets on the scale for a stored quantity: 400 of broiler
     * (10 maund) is 380 kg. Breeder and layer are handed over as they are stored.
     */
    public function deliveryWeight(float|string|null $quantity, float|string|null $kgPerMaund = null): ?float
    {
        if ($quantity === null) {
            return null;
        }

        return $this->losesWeight()
            ? round((float) $quantity * $this->deliveryKg($kgPerMaund) / Unit::KG_PER_MAUND, 2)
            : round((float) $quantity, 2);
    }

    /** The kg a maund is handed over as: what was set, or the standard. */
    private function deliveryKg(float|string|null $kgPerMaund): float
    {
        return (float) $kgPerMaund > 0 ? (float) $kgPerMaund : Unit::DELIVERY_KG_PER_MAUND;
    }

    /** The kg a stored quantity loses on the way by the standard: 20 kg for 400 of broiler, nothing for the others. */
    public function standardLoss(float|string|null $quantity): float
    {
        return round((float) $quantity - (float) $this->deliveryWeight($quantity), 2);
    }

    /** The other way: a weight on the customer's scale as it is stored. 38 kg of broiler is 40 (one maund). */
    public function fromDeliveryWeight(float $weight, float|string|null $kgPerMaund = null): float
    {
        return $this->losesWeight()
            ? round($weight * Unit::KG_PER_MAUND / $this->deliveryKg($kgPerMaund), 2)
            : round($weight, 2);
    }

    /**
     * A quantity a customer said in $unit, converted to the base unit. Their kg
     * of broiler is weight in the hand: "200 kg" is 5.263 maund, stored as 210.53.
     */
    public function soldToBase(float $quantity, ?Unit $unit = null, float|string|null $kgPerMaund = null): float
    {
        return ($unit ?? $this->baseUnit()) === Unit::Kg
            ? $this->fromDeliveryWeight($quantity, $kgPerMaund)
            : $this->toBase($quantity, $unit);
    }

    /** "10 maund (400 kg)", "50 kg", "25 pcs": bought, collected or in stock. */
    public function format(float|string|null $quantity): string
    {
        return $this->describe((float) $quantity, (float) $quantity);
    }

    /** "10 maund (380 kg)", "50 kg", "25 pcs": ordered by or delivered to a customer. */
    public function formatDelivery(float|string|null $quantity, float|string|null $kgPerMaund = null): string
    {
        return $this->describe((float) $quantity, (float) $this->deliveryWeight($quantity, $kgPerMaund));
    }

    /** The quantity in the trade unit, with its $weight in kg beside it when that is another unit. */
    private function describe(float $quantity, float $weight): string
    {
        $base = $this->number($weight, 2).' '.$this->baseUnit()->short();

        if ($this->tradeUnit() === $this->baseUnit()) {
            return $base;
        }

        $trade = $this->number((float) $this->toTrade($quantity), 3).' '.$this->tradeUnit()->short();

        return $quantity === 0.0 ? $trade : "{$trade} ({$base})";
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
