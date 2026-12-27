<?php

namespace App\Support;

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * What is chosen on the customer report, and which orders and payments that
 * leaves. The account itself (what is owed) is never filtered.
 */
final readonly class CustomerReportFilters
{
    /** Show the deliveries and the payments, or only one of them. */
    public const array SHOW = ['all', 'deliveries', 'payments'];

    /** How far a bill is paid. */
    public const array BILLS = ['unpaid', 'partial', 'paid'];

    public function __construct(
        public string $from,
        public string $to,
        public ?PoultryType $type = null,
        public string $show = 'all',
        public ?PaymentMethod $method = null,
        public ?string $bill = null,
        public ?int $driver = null,
    ) {}

    /** Something besides the dates is chosen, so not every amount is listed. */
    public function narrows(): bool
    {
        return $this->type !== null || $this->show !== 'all' || $this->method !== null || $this->bill !== null || $this->driver !== null;
    }

    /** @return HasMany<Order, Customer> */
    public function orders(Customer $customer): HasMany
    {
        $query = $customer->orders()
            ->whereBetween('delivery_date', [$this->from, $this->to])
            ->when($this->type, fn ($q) => $q->whereHas('items', fn ($q) => $q->where('poultry_type', $this->type)))
            // A payment method is about payments only.
            ->when($this->show === 'payments' || $this->method !== null, fn ($q) => $q->whereRaw('1 = 0'));

        $this->matchOrder($query);

        return $query;
    }

    /**
     * With a driver or a kind of bill, only what was paid on those orders.
     *
     * @return HasMany<Payment, Customer>
     */
    public function payments(Customer $customer): HasMany
    {
        return $customer->payments()
            ->whereBetween('paid_on', [$this->from, $this->to])
            ->when($this->method, fn ($q) => $q->where('method', $this->method))
            ->when($this->show === 'deliveries', fn ($q) => $q->whereRaw('1 = 0'))
            ->when($this->driver !== null || $this->bill !== null, fn ($q) => $q->whereHas('order', fn ($q) => $this->matchOrder($q)));
    }

    private function matchOrder(Builder $query): void
    {
        if ($this->driver !== null) {
            $query->whereHas('trip', fn ($q) => $q->where('driver_id', $this->driver));
        }

        if ($this->bill === null) {
            return;
        }

        $query->whereIn('status', OrderStatus::delivered());

        match ($this->bill) {
            'paid' => $query->whereColumn('paid_amount', '>=', 'total_amount'),
            'partial' => $query->where('paid_amount', '>', 0)->whereColumn('paid_amount', '<', 'total_amount'),
            default => $query->where('paid_amount', '<=', 0)->where('total_amount', '>', 0),
        };
    }
}
