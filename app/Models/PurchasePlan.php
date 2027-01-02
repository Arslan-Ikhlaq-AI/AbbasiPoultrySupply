<?php

namespace App\Models;

use App\Enums\PlanStatus;
use App\Enums\PoultryType;
use App\Models\Concerns\HasBackupId;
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
 * @property array<string, array{mode: string, use: float|null, extra: float}>|null $stock_options How warehouse stock is used per type
 * @property int|null $confirmed_by
 * @property Carbon|null $confirmed_at
 * @property Carbon|null $sent_at
 */
#[Fillable(['plan_date', 'status', 'note', 'stock_options', 'confirmed_by', 'confirmed_at', 'sent_at'])]
class PurchasePlan extends Model
{
    use HasBackupId;

    protected $attributes = ['status' => 'draft'];

    protected function casts(): array
    {
        return [
            'status' => PlanStatus::class,
            'stock_options' => 'array',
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

    /**
     * How this plan uses the warehouse for one type:
     *   auto    use what is in the warehouse first (the default)
     *   skip    leave the warehouse alone, buy everything fresh
     *   custom  use only `use` from the warehouse
     * and `extra`: buy this much more to put into the warehouse.
     *
     * @return array{mode: string, use: float|null, extra: float}
     */
    public function stockOption(PoultryType $type): array
    {
        $option = $this->stock_options[$type->value] ?? [];

        return [
            'mode' => in_array($option['mode'] ?? null, ['auto', 'skip', 'custom'], true) ? $option['mode'] : 'auto',
            'use' => isset($option['use']) ? (float) $option['use'] : null,
            'extra' => (float) ($option['extra'] ?? 0),
        ];
    }

    public function isConfirmed(): bool
    {
        return $this->status === PlanStatus::Confirmed;
    }
}
