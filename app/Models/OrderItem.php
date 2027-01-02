<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $order_id
 * @property PoultryType $poultry_type
 * @property string $quantity
 * @property string $kg_per_maund the kg of broiler this customer gets for a maund on this order
 * @property string|null $rate
 * @property string $discount
 * @property string|null $delivered_quantity
 * @property string $dead_quantity
 * @property string|null $manual_dead_amount taken off for the dead birds, typed by hand; null = worked out from the rate
 * @property string $amount
 */
#[Fillable(['order_id', 'poultry_type', 'quantity', 'kg_per_maund', 'rate', 'discount', 'delivered_quantity', 'dead_quantity', 'manual_dead_amount', 'amount'])]
class OrderItem extends Model
{
    use HasBackupId;

    protected $attributes = ['kg_per_maund' => Unit::DELIVERY_KG_PER_MAUND, 'amount' => 0, 'discount' => 0, 'dead_quantity' => 0];

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'quantity' => 'decimal:2',
            'kg_per_maund' => 'decimal:2',
            'rate' => 'decimal:4',
            'discount' => 'decimal:4',
            'delivered_quantity' => 'decimal:2',
            'dead_quantity' => 'decimal:2',
            'manual_dead_amount' => 'decimal:2',
            'amount' => 'decimal:2',
        ];
    }

    /** What this customer gets on the scale for a stored quantity: 400 (10 maund) at 37.5 kg a maund is 375 kg. */
    public function weightOf(float|string|null $quantity): ?float
    {
        return $this->poultry_type->deliveryWeight($quantity, $this->kg_per_maund);
    }

    /** The other way: a weight on this customer's scale, as it is stored. */
    public function fromWeight(float $weight): float
    {
        return $this->poultry_type->fromDeliveryWeight($weight, $this->kg_per_maund);
    }

    /** "10 maund (375 kg)": a stored quantity as this customer gets it. */
    public function describe(float|string|null $quantity): string
    {
        return $this->poultry_type->formatDelivery($quantity, $this->kg_per_maund);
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

    /** Money taken off the bill for the dead birds: typed by hand, or by the rate. */
    public function deadAmount(): float
    {
        if ($this->manual_dead_amount !== null) {
            return (float) $this->manual_dead_amount;
        }

        $dead = min((float) $this->dead_quantity, (float) $this->delivered_quantity);

        return round(max(0, $dead) * $this->netRate(), 2);
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
