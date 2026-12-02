<?php

namespace App\Models;

use App\Enums\OrderStatus;
use App\Support\PhoneNumber;
use Database\Factories\CustomerFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $name
 * @property string $phone
 * @property string|null $contact_person
 * @property string|null $address
 * @property string|null $area
 * @property string|null $notes
 * @property string $opening_balance
 * @property string|null $credit_limit
 * @property bool $is_active
 * @property bool $needs_review
 * @property string $source
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property string|float|null $orders_sum_total_amount
 * @property string|float|null $payments_sum_amount
 */
#[Fillable([
    'name', 'phone', 'contact_person', 'address', 'area', 'notes',
    'opening_balance', 'credit_limit', 'is_active', 'needs_review', 'source',
])]
class Customer extends Model
{
    /** @use HasFactory<CustomerFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'opening_balance' => 'decimal:2',
            'credit_limit' => 'decimal:2',
            'is_active' => 'boolean',
            'needs_review' => 'boolean',
        ];
    }

    /** @return HasMany<Order, $this> */
    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    /** @return HasMany<Payment, $this> */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /** @param  Builder<Customer>  $query */
    #[Scope]
    protected function active(Builder $query): void
    {
        $query->where('is_active', true);
    }

    /**
     * Adds the two sums that balance() needs, so lists do not run a query per customer.
     *
     * @param  Builder<Customer>  $query
     */
    #[Scope]
    protected function withBalance(Builder $query): void
    {
        $query->withSum('orders', 'total_amount')->withSum('payments', 'amount');
    }

    /**
     * What the customer owes us: opening balance + everything delivered - everything paid.
     * A negative number means the customer has paid in advance.
     */
    public function balance(): float
    {
        $billed = array_key_exists('orders_sum_total_amount', $this->attributes)
            ? (float) $this->orders_sum_total_amount
            : (float) $this->orders()->sum('total_amount');

        $paid = array_key_exists('payments_sum_amount', $this->attributes)
            ? (float) $this->payments_sum_amount
            : (float) $this->payments()->sum('amount');

        return round((float) $this->opening_balance + $billed - $paid, 2);
    }

    /** The part of the opening balance that is still unpaid (never below zero). */
    public function openingOutstanding(): float
    {
        $paid = (float) $this->payments()->whereNull('order_id')->sum('amount');

        return max(0, round((float) $this->opening_balance - $paid, 2));
    }

    public function isOverLimit(): bool
    {
        return $this->credit_limit !== null && $this->balance() > (float) $this->credit_limit;
    }

    public function hasOpenOrders(): bool
    {
        return $this->orders()->whereIn('status', OrderStatus::open())->exists();
    }

    public function phoneDisplay(): string
    {
        return PhoneNumber::display($this->phone);
    }
}
