<?php

namespace App\Models;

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
 * @property string|null $contact_person
 * @property string $phone
 * @property string|null $location
 * @property string|null $notes
 * @property bool $is_active
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'contact_person', 'phone', 'location', 'notes', 'is_active'])]
class Vendor extends Model
{
    /** @use HasFactory<VendorFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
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
}
