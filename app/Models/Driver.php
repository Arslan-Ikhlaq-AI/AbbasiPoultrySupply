<?php

namespace App\Models;

use App\Models\Concerns\HasBackupId;
use App\Support\PhoneNumber;
use Database\Factories\DriverFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $name
 * @property string $phone
 * @property int|null $user_id
 * @property string|null $license_number
 * @property string|null $notes
 * @property bool $is_active
 */
#[Fillable(['name', 'phone', 'user_id', 'license_number', 'notes', 'is_active'])]
class Driver extends Model
{
    use HasBackupId;

    /** @use HasFactory<DriverFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<Trip, $this> */
    public function trips(): HasMany
    {
        return $this->hasMany(Trip::class);
    }

    /** @param  Builder<Driver>  $query */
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
