<?php

namespace App\Models;

use App\Enums\PoultryType;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $order_id
 * @property PoultryType $poultry_type
 * @property string $quantity
 * @property string|null $rate
 * @property string $discount
 * @property string|null $delivered_quantity
 * @property string $amount
 */
#[Fillable(['order_id', 'poultry_type', 'quantity', 'rate', 'discount', 'delivered_quantity', 'amount'])]
class OrderItem extends Model
{
    protected $attributes = ['amount' => 0, 'discount' => 0];

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'quantity' => 'decimal:2',
            'rate' => 'decimal:2',
            'discount' => 'decimal:4',
            'delivered_quantity' => 'decimal:2',
            'amount' => 'decimal:2',
        ];
    }

    /** What the customer pays per kg / piece: the rate less the discount (never below zero). */
    public function netRate(?float $rate = null): float
    {
        return max(0, round(($rate ?? (float) $this->rate) - (float) $this->discount, 4));
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
