<?php

namespace App\Models;

use App\Enums\SettlementKind;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One day closed off in the driver or the account settlement report, or its
 * customer collection marked done (kind "collection": the snapshot keeps what
 * was to be received, what came in and what was still owed at that moment).
 *
 * @property int $id
 * @property SettlementKind $kind
 * @property string $settlement_date
 * @property array<int|string, float>|null $handovers Driver id => cash handed in (driver kind only)
 * @property string|null $cash_counted Cash in hand when the day was closed (account kind only)
 * @property string|null $carry_amount Total cash in hand at the end of the day (account kind only); null = as calculated
 * @property string|null $note
 * @property array<string, mixed>|null $snapshot The report as it was when settled
 * @property Carbon|null $settled_at
 * @property int|null $settled_by
 * @property Carbon|null $unsettled_at
 * @property int|null $unsettled_by
 */
#[Fillable([
    'kind', 'settlement_date', 'handovers', 'cash_counted', 'carry_amount', 'note', 'snapshot',
    'settled_at', 'settled_by', 'unsettled_at', 'unsettled_by',
])]
class DaySettlement extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'kind' => SettlementKind::class,
            'handovers' => 'array',
            'snapshot' => 'array',
            'cash_counted' => 'decimal:2',
            'carry_amount' => 'decimal:2',
            'settled_at' => 'datetime',
            'unsettled_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function settler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'settled_by');
    }

    /** @return BelongsTo<User, $this> */
    public function unsettler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'unsettled_by');
    }

    public function isSettled(): bool
    {
        return $this->settled_at !== null;
    }

    public static function for(SettlementKind $kind, string $date): ?self
    {
        return self::query()->with('settler:id,name', 'unsettler:id,name')
            ->where('kind', $kind)
            ->where('settlement_date', $date)
            ->first();
    }
}
