<?php

namespace App\Models;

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
 * @property string $rate
 * @property int|null $quantity
 * @property string|null $note
 * @property RateSource $source
 * @property int|null $recorded_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['vendor_id', 'rate_date', 'rate', 'quantity', 'note', 'source', 'recorded_by'])]
class DailyRate extends Model
{
    /** @use HasFactory<DailyRateFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'rate' => 'decimal:2',
            'quantity' => 'integer',
            'source' => RateSource::class,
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
