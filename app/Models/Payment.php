<?php

namespace App\Models;

use App\Enums\ClearanceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Models\Concerns\HasBackupId;
use App\Models\Concerns\SortsByCustomerRoute;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Money received from a customer.
 *
 * Bounced payments are hidden from every query by default (the "counted"
 * scope), so balances, reports and settlements only add up money that
 * arrived or is on its way. Use withBounced() to list them too.
 *
 * @property int $id
 * @property int $customer_id
 * @property int|null $order_id
 * @property string $amount
 * @property string $paid_on
 * @property PaymentMethod $method
 * @property PaymentSource $source
 * @property ClearanceStatus $status
 * @property string|null $reference
 * @property string|null $cleared_on
 * @property string|null $bounced_on
 * @property string|null $status_note
 * @property string $balance_before
 * @property string $balance_after
 * @property string $receipt
 * @property string|null $note
 * @property int|null $collected_by
 * @property Carbon|null $created_at
 */
#[Fillable([
    'customer_id', 'order_id', 'amount', 'paid_on', 'method', 'source',
    'status', 'reference', 'cleared_on', 'bounced_on', 'status_note',
    'balance_before', 'balance_after', 'receipt', 'note', 'collected_by',
])]
class Payment extends Model
{
    use HasBackupId;
    use SortsByCustomerRoute;

    protected $attributes = ['status' => 'cleared'];

    protected static function booted(): void
    {
        static::addGlobalScope('counted', function (Builder $query): void {
            $query->where($query->qualifyColumn('status'), '!=', ClearanceStatus::Bounced->value);
        });
    }

    /**
     * Include bounced payments (for history lists and the receipt).
     *
     * @param  Builder<Payment>  $query
     */
    #[Scope]
    protected function withBounced(Builder $query): void
    {
        $query->withoutGlobalScope('counted');
    }

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'balance_before' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'method' => PaymentMethod::class,
            'source' => PaymentSource::class,
            'status' => ClearanceStatus::class,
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
