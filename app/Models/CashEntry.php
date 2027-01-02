<?php

namespace App\Models;

use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * A cash amount typed in by hand for one day: the previous cash, today's cash
 * or the total cash. What has no row is worked out (see App\Services\CashService).
 *
 * @property int $id
 * @property string $amount_date
 * @property 'previous'|'today'|'total' $kind
 * @property string $amount
 * @property string|null $note
 * @property int|null $set_by
 * @property Carbon $set_at
 */
#[Fillable(['amount_date', 'kind', 'amount', 'note', 'set_by', 'set_at'])]
class CashEntry extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'set_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function setter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'set_by');
    }
}
