<?php

namespace App\Http\Requests\Concerns;

use App\Enums\PoultryType;
use App\Enums\Unit;
use Closure;
use Illuminate\Validation\Rule;

/**
 * People type quantities in kg, maund or pieces; the app stores kg and pieces.
 * Form requests use this to validate the unit and convert on the way in.
 */
trait ReadsQuantities
{
    /**
     * Rules for a poultry type + quantity + unit trio.
     *
     * @return array<string, mixed>
     */
    protected function quantityRules(string $prefix = '', bool $required = true): array
    {
        return [
            $prefix.'poultry_type' => [$required ? 'required' : 'sometimes', Rule::enum(PoultryType::class)],
            $prefix.'quantity' => [$required ? 'required' : 'sometimes', 'numeric', 'gt:0', 'max:1000000'],
            $prefix.'unit' => ['nullable', Rule::enum(Unit::class), $this->unitFits($prefix)],
        ];
    }

    /** The unit must be one the poultry type is sold in (no "maund" for breeder). */
    protected function unitFits(string $prefix = '', string $typeField = 'poultry_type'): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) use ($prefix, $typeField): void {
            $path = str_contains($prefix, '*')
                ? preg_replace('/[^.]+$/', $typeField, $attribute)
                : $prefix.$typeField;

            $type = PoultryType::tryFrom((string) $this->input((string) $path));
            $unit = Unit::tryFrom((string) $value);

            if ($type && $unit && ! $type->allows($unit)) {
                $fail(__(':type is measured in :base_unit.', ['type' => __($type->label()), 'base_unit' => __($type->tradeUnit()->short())]));
            }
        };
    }

    /**
     * A quantity converted to kg / pieces.
     *
     * @param  array<string, mixed>  $row
     */
    protected function baseQuantity(array $row, string $quantityKey = 'quantity', string $unitKey = 'unit'): float
    {
        $type = $row['poultry_type'] instanceof PoultryType ? $row['poultry_type'] : PoultryType::from((string) $row['poultry_type']);

        return $type->toBase((float) $row[$quantityKey], Unit::tryFrom((string) ($row[$unitKey] ?? '')));
    }

    /**
     * A rate converted to "per kg" / "per piece".
     *
     * @param  array<string, mixed>  $row
     */
    protected function baseRate(array $row, string $rateKey = 'rate', string $unitKey = 'rate_unit'): float
    {
        $type = $row['poultry_type'] instanceof PoultryType ? $row['poultry_type'] : PoultryType::from((string) $row['poultry_type']);

        return $type->rateToBase((float) $row[$rateKey], Unit::tryFrom((string) ($row[$unitKey] ?? '')));
    }
}
