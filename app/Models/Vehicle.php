<?php

namespace App\Models;

use App\Models\Concerns\HasBackupId;
use Database\Factories\VehicleFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $name
 * @property string $plate_number
 * @property int|null $capacity_kg
 * @property string|null $notes
 * @property bool $is_active
 */
#[Fillable(['name', 'plate_number', 'capacity_kg', 'notes', 'is_active'])]
class Vehicle extends Model
{
    use HasBackupId;

    /** @use HasFactory<VehicleFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'capacity_kg' => 'integer'];
    }

    /** @return HasMany<Trip, $this> */
    public function trips(): HasMany
    {
        return $this->hasMany(Trip::class);
    }

    /** @param  Builder<Vehicle>  $query */
    #[Scope]
    protected function active(Builder $query): void
    {
        $query->where('is_active', true);
    }
}
