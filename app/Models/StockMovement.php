<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $movement_date
 * @property PoultryType $poultry_type
 * @property StockMovementType $type
 * @property string $quantity
 * @property string $warehouse_change
 * @property string $vehicle_change
 * @property int|null $trip_id
 * @property int|null $purchase_id
 * @property int|null $order_item_id
 * @property int|null $trip_transfer_id
 * @property string|null $reason
 * @property int|null $created_by
 * @property Carbon|null $created_at
 */
#[Fillable([
    'movement_date', 'poultry_type', 'type', 'quantity', 'warehouse_change', 'vehicle_change',
    'trip_id', 'purchase_id', 'order_item_id', 'trip_transfer_id', 'reason', 'created_by',
])]
class StockMovement extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'type' => StockMovementType::class,
            'quantity' => 'decimal:2',
            'warehouse_change' => 'decimal:2',
            'vehicle_change' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<Trip, $this> */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /** @return BelongsTo<OrderItem, $this> */
    public function orderItem(): BelongsTo
    {
        return $this->belongsTo(OrderItem::class);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
