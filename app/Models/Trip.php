<?php

namespace App\Models;

use App\Enums\TripStatus;
use Database\Factories\TripFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A driver and a vehicle working together on one day.
 *
 * @property int $id
 * @property string $trip_date
 * @property int $driver_id
 * @property int $vehicle_id
 * @property TripStatus $status
 * @property Carbon|null $dispatched_at
 * @property Carbon|null $completed_at
 * @property string|null $note
 * @property int|null $created_by
 */
#[Fillable(['trip_date', 'driver_id', 'vehicle_id', 'status', 'dispatched_at', 'completed_at', 'note', 'created_by'])]
class Trip extends Model
{
    /** @use HasFactory<TripFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'status' => TripStatus::class,
            'dispatched_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Driver, $this> */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /** @return BelongsTo<Vehicle, $this> */
    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    /** @return HasMany<Order, $this> */
    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    /** @return HasMany<PurchasePlanItem, $this> */
    public function pickups(): HasMany
    {
        return $this->hasMany(PurchasePlanItem::class);
    }

    /** @return HasMany<StockMovement, $this> */
    public function stockMovements(): HasMany
    {
        return $this->hasMany(StockMovement::class);
    }

    /** "Bilal Ahmed · LEA-1234" */
    public function label(): string
    {
        return $this->driver->name.' · '.$this->vehicle->plate_number;
    }
}
