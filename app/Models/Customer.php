<?php

namespace App\Models;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Models\Concerns\HasBackupId;
use App\Models\Concerns\HasFormLink;
use App\Support\PhoneNumber;
use Database\Factories\CustomerFactory;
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
 * @property string $name
 * @property string $phone
 * @property string|null $contact_person
 * @property string|null $address
 * @property string|null $area
 * @property int|null $route_position
 * @property string|null $notes
 * @property string $opening_balance
 * @property string|null $credit_limit
 * @property string $broiler_discount
 * @property string $broiler_discount_unit
 * @property string $breeder_discount
 * @property string $breeder_discount_unit
 * @property string $layer_discount
 * @property string $broiler_kg_per_maund the kg of broiler they get for a maund (we buy 40)
 * @property bool $is_active
 * @property bool $needs_review
 * @property bool $is_random bought from a driver on the way, not a regular customer (yet)
 * @property string $source
 * @property string|null $form_token Secret part of the order form link
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property string|float|null $orders_sum_total_amount
 * @property string|float|null $payments_sum_amount
 */
#[Fillable([
    'name', 'phone', 'contact_person', 'address', 'area', 'notes',
    'opening_balance', 'credit_limit', 'is_active', 'needs_review', 'source',
    'broiler_discount', 'broiler_discount_unit', 'breeder_discount', 'breeder_discount_unit', 'layer_discount',
    'broiler_kg_per_maund',
    'usual_driver_id', 'is_random',
])]
class Customer extends Model
{
    use HasBackupId;

    /** @use HasFactory<CustomerFactory> */
    use HasFactory;

    use HasFormLink;

    public const int KG_PER_MAUND = 40;

    /** Sorts customers without a place on the route after everyone on it. */
    public const int OFF_ROUTE = 1000000000;

    protected $attributes = [
        'is_random' => false,
        'broiler_discount' => 0,
        'broiler_discount_unit' => 'maund',
        'breeder_discount' => 0,
        'breeder_discount_unit' => 'kg',
        'layer_discount' => 0,
        'broiler_kg_per_maund' => Unit::DELIVERY_KG_PER_MAUND,
    ];

    protected function casts(): array
    {
        return [
            // Place on the usual delivery route; only CustomerRouteService writes it.
            'route_position' => 'integer',
            'opening_balance' => 'decimal:2',
            'credit_limit' => 'decimal:2',
            'broiler_discount' => 'decimal:2',
            'breeder_discount' => 'decimal:2',
            'layer_discount' => 'decimal:2',
            'broiler_kg_per_maund' => 'decimal:2',
            'is_active' => 'boolean',
            'needs_review' => 'boolean',
            'is_random' => 'boolean',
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
     * Without those who only bought from a driver on the way.
     *
     * @param  Builder<Customer>  $query
     */
    #[Scope]
    protected function regular(Builder $query): void
    {
        $query->where('is_random', false);
    }

    /**
     * The order customers are listed in everywhere: first stop of the usual
     * delivery route first, then those not on the route, by name.
     *
     * @param  Builder<Customer>  $query
     */
    #[Scope]
    protected function byRoute(Builder $query): void
    {
        $query->orderByRaw('COALESCE(route_position, '.self::OFF_ROUTE.')')->orderBy('name')->orderBy('id');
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

    /**
     * The usual discount for each type, as typed (amount + unit) and per kg / piece,
     * which is what an order item stores.
     *
     * @return array<string, array{amount: float, unit: string, per_base: float}>
     */
    public function discounts(): array
    {
        $discounts = [];

        foreach (PoultryType::cases() as $type) {
            $amount = (float) $this->getAttribute($type->value.'_discount');
            $unit = $type === PoultryType::Layer ? 'piece' : ($this->getAttribute($type->value.'_discount_unit') ?: $type->tradeUnit()->value);

            $discounts[$type->value] = [
                'amount' => $amount,
                'unit' => $unit,
                'per_base' => round($unit === 'maund' ? $amount / self::KG_PER_MAUND : $amount, 4),
            ];
        }

        return $discounts;
    }

    /** Rs off per kg / piece that a new order for this customer starts with. */
    public function discountFor(PoultryType $type): float
    {
        return $this->discounts()[$type->value]['per_base'];
    }

    public function phoneDisplay(): string
    {
        return PhoneNumber::display($this->phone);
    }

    /**
     * The driver who normally delivers to this customer: new orders go on that
     * driver's trip for the day by themselves.
     *
     * @return BelongsTo<Driver, $this>
     */
    public function usualDriver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'usual_driver_id');
    }

    protected function formRoute(): string
    {
        return 'customer-form.show';
    }
}
