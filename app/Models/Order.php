<?php

namespace App\Models;

use App\Enums\OrderStatus;
use Database\Factories\OrderFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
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
 * @property int|null $stop_number
 * @property Carbon|null $sent_at
 * @property Carbon|null $delivered_at
 * @property string $total_amount
 * @property string $paid_amount
 * @property string|null $payments_max_paid_on
 * @property string|null $note
 * @property string|null $failure_reason
 * @property string|null $dead_note
 * @property Carbon|null $dead_reported_at
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'customer_id', 'delivery_date', 'status', 'source', 'trip_id', 'stop_number', 'sent_at', 'delivered_at',
    'total_amount', 'paid_amount', 'note', 'failure_reason', 'dead_note', 'dead_reported_at', 'created_by',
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
            'stop_number' => 'integer',
            'sent_at' => 'datetime',
            'delivered_at' => 'datetime',
            'dead_reported_at' => 'datetime',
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

    /**
     * The order the driver delivers in: by stop number, then (orders that never
     * got one) as they were made.
     *
     * @param  Builder<Order>  $query
     */
    #[Scope]
    protected function inRouteOrder(Builder $query): void
    {
        $query->orderByRaw('stop_number IS NULL')->orderBy('stop_number')->orderBy('id');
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

    /** Expected value before delivery: ordered quantity x (rate - discount). */
    public function estimatedAmount(): float
    {
        return round($this->items->sum(fn (OrderItem $i) => (float) $i->quantity * $i->netRate()), 2);
    }

    /** Money taken off by the discounts: on what was delivered, or on what was ordered before that. */
    public function discountAmount(): float
    {
        $delivered = $this->status->isDelivered();

        return round($this->items->sum(function (OrderItem $i) use ($delivered) {
            $quantity = $delivered ? $i->billedQuantity() : (float) $i->quantity;

            return $quantity * ((float) $i->rate - $i->netRate());
        }), 2);
    }

    /** Money taken off the bill for birds the customer found dead after the delivery. */
    public function deadAmount(): float
    {
        if (! $this->status->isDelivered()) {
            return 0.0;
        }

        return round($this->items->sum(fn (OrderItem $i) => $i->deadAmount()), 2);
    }

    /**
     * Adds "rate_pending" to each order: true when one of its types has no
     * selling rate set for the order's own day (it is still on an older day's rate).
     */
    #[Scope]
    protected function withRatePending(Builder $query): void
    {
        $query->withExists(['items as rate_pending' => fn (Builder $items) => $items->whereNotExists(
            fn ($rates) => $rates->selectRaw('1')
                ->from('selling_rates')
                ->whereColumn('selling_rates.poultry_type', 'order_items.poultry_type')
                ->whereColumn('selling_rates.rate_date', 'orders.delivery_date'),
        )]);
    }

    /**
     * Still waiting for the day's selling rate. Such an order was made before
     * the rate was set, carries an earlier day's rate, and may not go to a
     * driver until the day's rate is set.
     */
    public function ratePending(): bool
    {
        if (! $this->status->isOpen()) {
            return false;
        }

        if (array_key_exists('rate_pending', $this->attributes)) {
            return (bool) $this->attributes['rate_pending'];
        }

        $types = $this->items->map(fn (OrderItem $i) => $i->poultry_type->value)->unique();

        if ($types->isEmpty()) {
            return false;
        }

        $set = SellingRate::query()
            ->where('rate_date', $this->delivery_date)
            ->whereIn('poultry_type', $types->all())
            ->count();

        return $set < $types->count();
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
