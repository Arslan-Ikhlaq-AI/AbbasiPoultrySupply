<?php

namespace App\Models;

use App\Enums\TripStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Concerns\HasBackupId;
use Database\Factories\TripFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A driver and a vehicle working together on one trip.
 *
 * A trip has two dates: the day it was made (created_date), when the driver can
 * already collect from the vendors, and the day its orders are delivered
 * (trip_date). They are often the same day.
 *
 * A vehicle can go out in shifts: one driver has it first, then hands it
 * (with what is still on it) to the next driver. Each driver has their own
 * trip; "shift" is their place in that order (1 = first).
 *
 * @property int $id
 * @property string $trip_date The delivery date: the day its orders are delivered
 * @property string $created_date The day the trip was made; vendors can be collected from that day on
 * @property int $driver_id
 * @property int $vehicle_id
 * @property int $shift
 * @property TripStatus $status
 * @property Carbon|null $dispatched_at
 * @property Carbon|null $completed_at
 * @property Carbon|null $ended_at When the driver or the office ended the trip; it is off the driver's app from then on
 * @property string|null $note
 * @property int|null $created_by
 */
#[Fillable(['trip_date', 'created_date', 'driver_id', 'vehicle_id', 'shift', 'status', 'dispatched_at', 'completed_at', 'ended_at', 'note', 'created_by'])]
class Trip extends Model
{
    use HasBackupId;

    /** @use HasFactory<TripFactory> */
    use HasFactory;

    protected $attributes = ['status' => 'planned', 'shift' => 1];

    /** "Trip 1, 2, 3..." of its delivery day, when TripService::number() worked it out. */
    public ?int $number = null;

    /** How many drivers have this vehicle on this day (worked out once per model). */
    private ?int $shiftCount = null;

    protected static function booted(): void
    {
        // Made today, unless said otherwise; never after its own delivery day.
        static::creating(function (Trip $trip): void {
            $trip->created_date ??= min(today()->toDateString(), $trip->trip_date);
        });
    }

    protected function casts(): array
    {
        return [
            'shift' => 'integer',
            'status' => TripStatus::class,
            'dispatched_at' => 'datetime',
            'completed_at' => 'datetime',
            'ended_at' => 'datetime',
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
     * Trips that are going on on a day: made by then, and not past their delivery day.
     *
     * @param  Builder<Trip>  $query
     */
    #[Scope]
    protected function goingOn(Builder $query, string $date): void
    {
        $query->where('created_date', '<=', $date)->where('trip_date', '>=', $date);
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

    public function isEnded(): bool
    {
        return $this->ended_at !== null;
    }

    /** New work or stock on an ended trip would never reach the driver. */
    public function assertNotEnded(): void
    {
        if ($this->isEnded()) {
            throw new BusinessRuleException(__('The trip of :name has ended. Reopen the trip first.', ['name' => $this->loadMissing('driver')->driver->name]));
        }
    }

    /** "Bilal Ahmed · LEA-1234" */
    public function label(): string
    {
        return $this->driver->name.' · '.$this->vehicle->plate_number;
    }
}
