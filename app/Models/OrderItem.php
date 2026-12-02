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
 * @property string|null $delivered_quantity
 * @property string $amount
 */
#[Fillable(['order_id', 'poultry_type', 'quantity', 'rate', 'delivered_quantity', 'amount'])]
class OrderItem extends Model
{
    protected $attributes = ['amount' => 0];

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'quantity' => 'decimal:2',
            'rate' => 'decimal:2',
            'delivered_quantity' => 'decimal:2',
            'amount' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
