<?php

namespace App\Models;

use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Money received from a customer.
 *
 * @property int $id
 * @property int $customer_id
 * @property int|null $order_id
 * @property string $amount
 * @property string $paid_on
 * @property PaymentMethod $method
 * @property PaymentSource $source
 * @property string $balance_before
 * @property string $balance_after
 * @property string $receipt
 * @property string|null $note
 * @property int|null $collected_by
 * @property Carbon|null $created_at
 */
#[Fillable([
    'customer_id', 'order_id', 'amount', 'paid_on', 'method', 'source',
    'balance_before', 'balance_after', 'receipt', 'note', 'collected_by',
])]
class Payment extends Model
{
    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'balance_before' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'method' => PaymentMethod::class,
            'source' => PaymentSource::class,
        ];
    }

    /** @return BelongsTo<Customer, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    /** @return BelongsTo<User, $this> */
    public function collector(): BelongsTo
    {
        return $this->belongsTo(User::class, 'collected_by');
    }
}
