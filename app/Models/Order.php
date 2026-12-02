<?php

namespace App\Models;

use App\Enums\OrderStatus;
use Database\Factories\OrderFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $customer_id
 * @property string $delivery_date
 * @property OrderStatus $status
 * @property string $source
 * @property int|null $trip_id
 * @property Carbon|null $sent_at
 * @property Carbon|null $delivered_at
 * @property string $total_amount
 * @property string $paid_amount
 * @property string|null $note
 * @property string|null $failure_reason
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'customer_id', 'delivery_date', 'status', 'source', 'trip_id', 'sent_at', 'delivered_at',
    'total_amount', 'paid_amount', 'note', 'failure_reason', 'created_by',
])]
class Order extends Model
{
    /** @use HasFactory<OrderFactory> */
    use HasFactory;

    protected $attributes = ['status' => 'pending', 'source' => 'manual', 'total_amount' => 0, 'paid_amount' => 0];

    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'sent_at' => 'datetime',
            'delivered_at' => 'datetime',
            'total_amount' => 'decimal:2',
            'paid_amount' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<Customer, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /** @return HasMany<OrderItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    /** @return HasMany<Payment, $this> */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /** @return BelongsTo<Trip, $this> */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /** "#1024" */
    public function number(): string
    {
        return '#'.$this->id;
    }

    /** What is still owed on this order. */
    public function outstanding(): float
    {
        return max(0, round((float) $this->total_amount - (float) $this->paid_amount, 2));
    }

    /** Expected value before delivery: ordered quantity x rate. */
    public function estimatedAmount(): float
    {
        return round($this->items->sum(fn (OrderItem $i) => (float) $i->quantity * (float) $i->rate), 2);
    }

    /** unpaid | partial | paid, or null while nothing has been delivered. */
    public function paymentStatus(): ?string
    {
        if (! $this->status->isDelivered()) {
            return null;
        }

        return match (true) {
            $this->outstanding() <= 0 => 'paid',
            (float) $this->paid_amount > 0 => 'partial',
            default => 'unpaid',
        };
    }
}
