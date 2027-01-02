<?php

namespace App\Support;

use App\Enums\PoultryType;
use Illuminate\Support\Carbon;

/** Quantities, rates, money and dates as they are written on the PDFs, in the language of the user. */
class PaperText
{
    public static function money(float|int|null $amount): string
    {
        return ($amount < 0 ? '−' : '').__('Rs').' '.number_format(abs((float) $amount));
    }

    public static function type(string $type): string
    {
        return __(PoultryType::from($type)->label());
    }

    /** "10 maund (380 kg)", "50 kg", "25 pcs". $weight is the kg to show; missing = as it is stored. */
    public static function qty(string $type, float|int|null $quantity, float|int|null $weight = null): string
    {
        $poultry = PoultryType::from($type);
        $quantity = (float) $quantity;
        $text = self::number((float) $poultry->toTrade($quantity)).' '.__($poultry->tradeUnit()->short());

        return $poultry->tradeUnit() === $poultry->baseUnit() || $quantity === 0.0
            ? $text
            : $text.' ('.self::number((float) ($weight ?? $quantity)).' '.__($poultry->baseUnit()->short()).')';
    }

    /** On the customer's scale: broiler at their kg per maund (the standard when not given). */
    public static function delivery(string $type, float|int|null $quantity, float|int|null $kgPerMaund = null): string
    {
        return self::qty($type, $quantity, PoultryType::from($type)->deliveryWeight((float) $quantity, $kgPerMaund));
    }

    /** "Rs 20,800/maund" */
    public static function rate(string $type, float $rate): string
    {
        $poultry = PoultryType::from($type);

        return __('Rs').' '.self::number((float) $poultry->rateToTrade($rate)).'/'.__($poultry->tradeUnit()->short());
    }

    public static function day(string $date): string
    {
        return Carbon::parse($date)->format('d-m-Y');
    }

    public static function time(?string $at): string
    {
        return $at === null ? '' : Carbon::parse($at)->timezone(config('app.timezone'))->format('g:i A');
    }

    private static function number(float $value): string
    {
        return rtrim(rtrim(number_format($value, 3), '0'), '.');
    }
}
