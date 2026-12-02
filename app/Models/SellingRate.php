<?php

namespace App\Models;

use App\Enums\PoultryType;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $rate_date
 * @property PoultryType $poultry_type
 * @property string $rate
 * @property int|null $set_by
 */
#[Fillable(['rate_date', 'poultry_type', 'rate', 'set_by'])]
class SellingRate extends Model
{
    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'rate' => 'decimal:2',
        ];
    }

    /**
     * The selling rate to use on a day: that day's rate, or the most recent earlier one.
     */
    public static function rateFor(PoultryType $type, string $date): ?float
    {
        $rate = self::query()
            ->where('poultry_type', $type)
            ->where('rate_date', '<=', $date)
            ->orderByDesc('rate_date')
            ->value('rate');

        return $rate === null ? null : (float) $rate;
    }
}
