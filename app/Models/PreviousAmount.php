<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * The previous amount typed in by hand for the start of one day. Days without
 * a row carry on from the day before (see App\Services\PreviousAmountService).
 *
 * @property int $id
 * @property string $amount_date
 * @property string $amount
 * @property string|null $note
 * @property int|null $set_by
 * @property Carbon $set_at
 */
#[Fillable(['amount_date', 'amount', 'note', 'set_by', 'set_at'])]
class PreviousAmount extends Model
{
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
