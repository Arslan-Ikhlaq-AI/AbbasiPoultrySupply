<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Enums\RateSource;
use Database\Factories\DailyRateFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $vendor_id
 * @property string $rate_date Y-m-d (kept as a plain string so lookups by date are exact)
 * @property PoultryType $poultry_type
 * @property string $rate Rs per kg (per piece for layer)
 * @property bool $is_selected
 * @property int|null $quantity
 * @property string|null $note
 * @property string|null $farm_name Where the birds are collected
 * @property string|null $farm_address
 * @property string|null $farm_phone Digits with the country code, or the text as given
 * @property RateSource $source
 * @property int|null $recorded_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'vendor_id', 'rate_date', 'poultry_type', 'rate', 'quantity', 'note', 'source', 'is_selected', 'recorded_by',
    'farm_name', 'farm_address', 'farm_phone',
])]
class DailyRate extends Model
{
    /** @use HasFactory<DailyRateFactory> */
    use HasFactory;

    protected $attributes = ['poultry_type' => 'broiler', 'is_selected' => false];

    protected function casts(): array
    {
        return [
            'rate' => 'decimal:2',
            'quantity' => 'integer',
            'source' => RateSource::class,
            'poultry_type' => PoultryType::class,
            'is_selected' => 'boolean',
        ];
    }

    /** @return BelongsTo<Vendor, $this> */
    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    /** @return BelongsTo<User, $this> */
    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
