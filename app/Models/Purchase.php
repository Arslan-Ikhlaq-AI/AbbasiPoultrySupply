<?php

namespace App\Models;

use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $vendor_id
 * @property string $purchase_date
 * @property PoultryType $poultry_type
 * @property string $quantity What the vendor is paid for
 * @property string|null $received_quantity What reached the warehouse (null = all of it)
 * @property string $rate
 * @property string $amount
 * @property PurchaseKind $kind
 * @property int|null $purchase_plan_item_id
 * @property int|null $trip_id
 * @property string|null $note
 * @property int|null $created_by
 * @property Carbon|null $created_at
 */
#[Fillable([
    'vendor_id', 'purchase_date', 'poultry_type', 'quantity', 'received_quantity', 'rate', 'amount',
    'kind', 'purchase_plan_item_id', 'trip_id', 'note', 'created_by',
])]
class Purchase extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'kind' => PurchaseKind::class,
            'quantity' => 'decimal:2',
            'received_quantity' => 'decimal:2',
            'rate' => 'decimal:4',
            'amount' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<Vendor, $this> */
    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    /** @return BelongsTo<Trip, $this> */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /** @return BelongsTo<PurchasePlanItem, $this> */
    public function pickup(): BelongsTo
    {
        return $this->belongsTo(PurchasePlanItem::class, 'purchase_plan_item_id');
    }

    /** What came from the vendor, in kg / pieces. On guarantee that can be more than what is paid for. */
    public function taken(): float
    {
        return $this->pickup?->on_guarantee ? (float) $this->pickup->collected_quantity : (float) $this->quantity;
    }

    /** What reached the warehouse, in kg / pieces. */
    public function received(): float
    {
        return $this->received_quantity === null ? (float) $this->quantity : (float) $this->received_quantity;
    }

    /** Bought but never reached the warehouse (died or short on the way). */
    public function shortfall(): float
    {
        return round(max(0, (float) $this->quantity - $this->received()), 2);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
