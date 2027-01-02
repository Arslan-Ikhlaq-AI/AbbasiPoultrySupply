<?php

namespace App\Models;

use App\Enums\ContactTopic;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * A message someone sent from the contact form on the public website.
 *
 * @property int $id
 * @property string $name
 * @property string $phone
 * @property ContactTopic $topic
 * @property string $message
 * @property Carbon|null $done_at
 * @property int|null $done_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'phone', 'topic', 'message', 'done_at', 'done_by'])]
class ContactRequest extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'topic' => ContactTopic::class,
            'done_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function doneBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'done_by');
    }

    /**
     * Nobody has dealt with it yet.
     *
     * @param  Builder<ContactRequest>  $query
     */
    #[Scope]
    protected function waiting(Builder $query): void
    {
        $query->whereNull('done_at');
    }
}
