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
 * @property string $dead_quantity
 * @property string $amount
 */
#[Fillable(['order_id', 'poultry_type', 'quantity', 'rate', 'discount', 'delivered_quantity', 'dead_quantity', 'amount'])]
class OrderItem extends Model
{
    protected $attributes = ['amount' => 0, 'discount' => 0, 'dead_quantity' => 0];

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'quantity' => 'decimal:2',
            'rate' => 'decimal:4',
            'discount' => 'decimal:4',
            'delivered_quantity' => 'decimal:2',
            'dead_quantity' => 'decimal:2',
            'amount' => 'decimal:2',
        ];
    }

    /** What the customer pays per kg / piece: the rate less the discount (never below zero). */
    public function netRate(?float $rate = null): float
    {
        return max(0, round(($rate ?? (float) $this->rate) - (float) $this->discount, 4));
    }

    /**
     * What the customer pays for: what was handed over, less the birds they
     * found dead afterwards.
     */
    public function billedQuantity(): float
    {
        return max(0, round((float) $this->delivered_quantity - (float) $this->dead_quantity, 2));
    }

    /** Money taken off the bill for the dead birds. */
    public function deadAmount(): float
    {
        $dead = min((float) $this->dead_quantity, (float) $this->delivered_quantity);

        return round(max(0, $dead) * $this->netRate(), 2);
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
