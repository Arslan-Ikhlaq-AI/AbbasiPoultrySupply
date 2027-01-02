<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The driver of one order came short at the customer, and another driver gives
 * the rest. The quantity is already in the covering order's line.
 *
 * @property int $id
 * @property int $from_order_id the order that was short
 * @property int $to_order_id the order that gives the rest
 * @property PoultryType $poultry_type
 * @property string $quantity
 * @property string $bill_from taken off the first order's bill typed by hand
 * @property string $bill_to added to the second order's bill typed by hand
 */
#[Fillable(['from_order_id', 'to_order_id', 'poultry_type', 'quantity', 'bill_from', 'bill_to'])]
class OrderCover extends Model
{
    use HasBackupId;

    protected $attributes = ['bill_from' => 0, 'bill_to' => 0];

    protected function casts(): array
    {
        return ['poultry_type' => PoultryType::class, 'quantity' => 'decimal:2', 'bill_from' => 'decimal:2', 'bill_to' => 'decimal:2'];
    }

    /** @return BelongsTo<Order, $this> */
    public function from(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'from_order_id');
    }

    /** @return BelongsTo<Order, $this> */
    public function to(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'to_order_id');
    }
}
