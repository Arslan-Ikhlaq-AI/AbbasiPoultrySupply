<?php

namespace App\Models;

use App\Models\Concerns\HasBackupId;
use App\Models\Concerns\HasFormLink;
use App\Support\PhoneNumber;
use Database\Factories\VendorFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $name
 * @property string $kind vendor|broker
 * @property string $opening_balance
 * @property string|float|null $purchases_sum_amount
 * @property string|float|null $payments_sum_amount
 * @property string|null $payments_max_paid_on
 * @property string|null $purchases_max_purchase_date
 * @property string|null $contact_person
 * @property string $phone
 * @property string|null $location
 * @property string|null $notes
 * @property bool $is_active
 * @property string|null $form_token Secret part of the rate form link
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'kind', 'contact_person', 'phone', 'location', 'notes', 'opening_balance', 'is_active'])]
class Vendor extends Model
{
    use HasBackupId;

    /** @use HasFactory<VendorFactory> */
    use HasFactory;

    use HasFormLink;

    protected $attributes = ['kind' => 'vendor', 'opening_balance' => 0];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'opening_balance' => 'decimal:2',
        ];
    }

    /** @return HasMany<DailyRate, $this> */
    public function rates(): HasMany
    {
        return $this->hasMany(DailyRate::class);
    }

    /** @return HasOne<DailyRate, $this> */
    public function latestRate(): HasOne
    {
        return $this->hasOne(DailyRate::class)->latestOfMany('rate_date');
    }

    /** @return HasMany<Purchase, $this> */
    public function purchases(): HasMany
    {
        return $this->hasMany(Purchase::class);
    }

    /** @return HasMany<VendorPayment, $this> */
    public function payments(): HasMany
    {
        return $this->hasMany(VendorPayment::class);
    }

    /**
     * @param  Builder<Vendor>  $query
     */
    #[Scope]
    protected function withBalance(Builder $query): void
    {
        $query->withSum('purchases', 'amount')->withSum('payments', 'amount');
    }

    /** What we owe this vendor: opening balance + everything bought - everything paid. */
    public function balance(): float
    {
        $bought = array_key_exists('purchases_sum_amount', $this->attributes)
            ? (float) $this->purchases_sum_amount
            : (float) $this->purchases()->sum('amount');

        $paid = array_key_exists('payments_sum_amount', $this->attributes)
            ? (float) $this->payments_sum_amount
            : (float) $this->payments()->sum('amount');

        return round((float) $this->opening_balance + $bought - $paid, 2);
    }

    /** @param  Builder<Vendor>  $query */
    #[Scope]
    protected function active(Builder $query): void
    {
        $query->where('is_active', true);
    }

    public function phoneDisplay(): string
    {
        return PhoneNumber::display($this->phone);
    }

    protected function formRoute(): string
    {
        return 'vendor-form.show';
    }
}
