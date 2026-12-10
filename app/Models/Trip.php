<?php

namespace App\Models;

use App\Enums\TripStatus;
use Database\Factories\TripFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A driver and a vehicle working together on one day.
 *
 * A vehicle can go out in shifts: one driver has it first, then hands it
 * (with what is still on it) to the next driver. Each driver has their own
 * trip; "shift" is their place in that order (1 = first).
 *
 * @property int $id
 * @property string $trip_date
 * @property int $driver_id
 * @property int $vehicle_id
 * @property int $shift
 * @property TripStatus $status
 * @property Carbon|null $dispatched_at
 * @property Carbon|null $completed_at
 * @property string|null $note
 * @property int|null $created_by
 */
#[Fillable(['trip_date', 'driver_id', 'vehicle_id', 'shift', 'status', 'dispatched_at', 'completed_at', 'note', 'created_by'])]
class Trip extends Model
{
    /** @use HasFactory<TripFactory> */
    use HasFactory;

    protected $attributes = ['status' => 'planned', 'shift' => 1];

    /** How many drivers have this vehicle on this day (worked out once per model). */
    private ?int $shiftCount = null;

    protected function casts(): array
    {
        return [
            'shift' => 'integer',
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

    /**
     * The other drivers' trips on this vehicle on this day, in shift order.
     *
     * @return Builder<Trip>
     */
    public function sameVehicle(): Builder
    {
        return self::query()
            ->where('trip_date', $this->trip_date)
            ->where('vehicle_id', $this->vehicle_id)
            ->whereKeyNot($this->id)
            ->orderBy('shift')
            ->orderBy('id');
    }

    /** The driver who takes the vehicle over from this one, if any. */
    public function nextShift(): ?self
    {
        return $this->sameVehicle()->where('shift', '>', $this->shift)->first();
    }

    /** The driver who had the vehicle before this one, if any. */
    public function previousShift(): ?self
    {
        return $this->sameVehicle()->where('shift', '<', $this->shift)->reorder('shift', 'desc')->first();
    }

    /** 1 when the vehicle has a single driver that day. */
    public function shiftCount(): int
    {
        return $this->shiftCount ??= self::query()
            ->where('trip_date', $this->trip_date)
            ->where('vehicle_id', $this->vehicle_id)
            ->count();
    }

    /** "Bilal Ahmed · LEA-1234" */
    public function label(): string
    {
        return $this->driver->name.' · '.$this->vehicle->plate_number;
    }
}
