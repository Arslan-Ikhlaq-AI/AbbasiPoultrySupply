<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Enums\TransferStatus;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One vehicle carries birds for another: the second driver takes them over on the road.
 *
 * @property int $id
 * @property int $from_trip_id the vehicle that gives
 * @property int $to_trip_id the vehicle that takes
 * @property int|null $order_id the delivery they are for
 * @property PoultryType $poultry_type
 * @property string $quantity planned, in kg / pieces
 * @property string|null $moved_quantity what was really taken
 * @property TransferStatus $status
 * @property string|null $note
 * @property Carbon|null $done_at
 * @property int|null $created_by
 * @property int|null $done_by
 * @property-read Trip $from
 * @property-read Trip $to
 * @property-read Order|null $order
 */
#[Fillable(['from_trip_id', 'to_trip_id', 'order_id', 'poultry_type', 'quantity', 'moved_quantity', 'status', 'note', 'done_at', 'created_by', 'done_by'])]
class TripTransfer extends Model
{
    use HasBackupId;

    protected $attributes = ['status' => 'pending'];

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'status' => TransferStatus::class,
            'quantity' => 'decimal:2',
            'moved_quantity' => 'decimal:2',
            'done_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Trip, $this> */
    public function from(): BelongsTo
    {
        return $this->belongsTo(Trip::class, 'from_trip_id');
    }

    /** @return BelongsTo<Trip, $this> */
    public function to(): BelongsTo
    {
        return $this->belongsTo(Trip::class, 'to_trip_id');
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function isPending(): bool
    {
        return $this->status === TransferStatus::Pending;
    }
}
