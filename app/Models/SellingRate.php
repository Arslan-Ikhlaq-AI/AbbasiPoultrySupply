<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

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
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'rate' => 'decimal:4',
        ];
    }

    /**
     * Who set this rate.
     *
     * @return BelongsTo<User, $this>
     */
    public function setter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'set_by');
    }

    /**
     * The selling rate to use on a day: that day's rate, or the most recent earlier one.
     */
    public static function rateFor(PoultryType $type, string $date): ?float
    {
        $rate = self::latestFor($type, $date)?->rate;

        return $rate === null ? null : (float) $rate;
    }

    /** The rate row in force on a day: that day's own, or the most recent earlier one. */
    public static function latestFor(PoultryType $type, string $date): ?self
    {
        return self::query()
            ->where('poultry_type', $type)
            ->where('rate_date', '<=', $date)
            ->orderByDesc('rate_date')
            ->first();
    }

    /**
     * Per type: the rate in force on a day, the day it was set, and whether
     * it was set for that very day (false = still the rate of an earlier day).
     *
     * @return array<string, array{rate: float|null, rate_date: string|null, is_set: bool}>
     */
    public static function forDay(string $date): array
    {
        $rates = [];

        foreach (PoultryType::cases() as $type) {
            $row = self::latestFor($type, $date);

            $rates[$type->value] = [
                'rate' => $row === null ? null : (float) $row->rate,
                'rate_date' => $row?->rate_date,
                'is_set' => $row !== null && $row->rate_date === $date,
            ];
        }

        return $rates;
    }
}
