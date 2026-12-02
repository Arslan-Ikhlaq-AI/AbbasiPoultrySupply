<?php

namespace App\Models;

use App\Enums\PlanStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $plan_date
 * @property PlanStatus $status
 * @property string|null $note
 * @property int|null $confirmed_by
 * @property Carbon|null $confirmed_at
 * @property Carbon|null $sent_at
 */
#[Fillable(['plan_date', 'status', 'note', 'confirmed_by', 'confirmed_at', 'sent_at'])]
class PurchasePlan extends Model
{
    protected $attributes = ['status' => 'draft'];

    protected function casts(): array
    {
        return [
            'status' => PlanStatus::class,
            'confirmed_at' => 'datetime',
            'sent_at' => 'datetime',
        ];
    }

    /** @return HasMany<PurchasePlanItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(PurchasePlanItem::class);
    }

    /** @return BelongsTo<User, $this> */
    public function confirmer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmed_by');
    }

    public function isConfirmed(): bool
    {
        return $this->status === PlanStatus::Confirmed;
    }
}
