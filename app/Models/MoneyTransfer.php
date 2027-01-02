<?php

namespace App\Models;

use App\Enums\MoneyAccount;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Money moved from one of our accounts to another (cash to the bank,
 * Easypaisa to the bank). With only one side it is a correction of that
 * account's balance.
 *
 * @property int $id
 * @property string $moved_on
 * @property MoneyAccount|null $from_account
 * @property MoneyAccount|null $to_account
 * @property string $amount
 * @property string|null $reference
 * @property string|null $note
 * @property int|null $created_by
 * @property Carbon|null $created_at
 */
#[Fillable(['moved_on', 'from_account', 'to_account', 'amount', 'reference', 'note', 'created_by'])]
class MoneyTransfer extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'from_account' => MoneyAccount::class,
            'to_account' => MoneyAccount::class,
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
