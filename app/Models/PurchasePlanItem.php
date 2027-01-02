<?php

namespace App\Models;

use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Models\Concerns\HasBackupId;
use Database\Factories\PurchasePlanItemFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;

/**
 * One pickup: collect this much of this type from this vendor.
 *
 * @property int $id
 * @property int $purchase_plan_id
 * @property int $vendor_id
 * @property PoultryType $poultry_type
 * @property string $quantity
 * @property string|null $rate
 * @property bool $on_guarantee We pay the vendor only for what is delivered (weak or ill birds)
 * @property int|null $trip_id
 * @property Carbon|null $sent_at When it went to the driver's app; null while the office is still preparing it
 * @property PickupStatus $status
 * @property string|null $collected_quantity
 * @property string|null $delivered_quantity On guarantee: delivered, when typed by hand; null = the rest (see deliveredQuantity)
 * @property string|null $warehouse_quantity On guarantee: not sold, kept in our warehouse and paid for
 * @property string|null $died_quantity On guarantee: died, so the vendor is not paid for it
 * @property string|null $given_back_quantity On guarantee: not sold, back at the vendor
 * @property string|null $agreed_amount On guarantee: what we agreed to pay the vendor; null = quantity x rate
 * @property Carbon|null $guarantee_finished_at When these were filled in; null = still being sold
 * @property Carbon|null $collected_at
 * @property int|null $collected_by
 * @property string|null $note
 * @property string|null $farm_name Where to collect, copied from the vendor's rate for the day
 * @property string|null $farm_address
 * @property string|null $farm_phone
 */
#[Fillable([
    'purchase_plan_id', 'vendor_id', 'poultry_type', 'quantity', 'rate', 'on_guarantee', 'trip_id', 'sent_at',
    'status', 'collected_quantity', 'delivered_quantity', 'warehouse_quantity', 'died_quantity', 'given_back_quantity', 'agreed_amount',
    'guarantee_finished_at', 'collected_at', 'collected_by', 'note',
    'farm_name', 'farm_address', 'farm_phone',
])]
class PurchasePlanItem extends Model
{
    use HasBackupId;

    /** @use HasFactory<PurchasePlanItemFactory> */
    use HasFactory;

    protected $attributes = ['status' => 'pending', 'on_guarantee' => false];

    protected function casts(): array
    {
        return [
            'poultry_type' => PoultryType::class,
            'status' => PickupStatus::class,
            'quantity' => 'decimal:2',
            'rate' => 'decimal:4',
            'on_guarantee' => 'boolean',
            'collected_quantity' => 'decimal:2',
            'delivered_quantity' => 'decimal:2',
            'warehouse_quantity' => 'decimal:2',
            'died_quantity' => 'decimal:2',
            'given_back_quantity' => 'decimal:2',
            'agreed_amount' => 'decimal:2',
            'guarantee_finished_at' => 'datetime',
            'collected_at' => 'datetime',
            'sent_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<PurchasePlan, $this> */
    public function plan(): BelongsTo
    {
        return $this->belongsTo(PurchasePlan::class, 'purchase_plan_id');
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

    /**
     * Who said it was collected: the driver from the app, or someone in the office.
     *
     * @return BelongsTo<User, $this>
     */
    public function collector(): BelongsTo
    {
        return $this->belongsTo(User::class, 'collected_by');
    }

    /** @return HasOne<Purchase, $this> */
    public function purchase(): HasOne
    {
        return $this->hasOne(Purchase::class);
    }

    public function isSent(): bool
    {
        return $this->sent_at !== null;
    }

    /** Collected on guarantee, and nobody has said yet how much died or went back. */
    public function isGuaranteeOpen(): bool
    {
        return $this->on_guarantee && $this->status === PickupStatus::Collected && $this->guarantee_finished_at === null;
    }

    /**
     * What the vendor is paid for, in kg / pieces: all that was collected. On
     * guarantee nothing until it is finished, then what was delivered and what
     * we kept in our warehouse.
     */
    public function payableQuantity(): float
    {
        if ($this->status !== PickupStatus::Collected || $this->isGuaranteeOpen()) {
            return 0.0;
        }

        return $this->guarantee_finished_at === null
            ? round((float) $this->collected_quantity, 2)
            : round($this->deliveredQuantity() + (float) $this->warehouse_quantity, 2);
    }

    /** On guarantee and finished: delivered to customers, as typed; else what is not accounted for otherwise. */
    public function deliveredQuantity(): float
    {
        return $this->delivered_quantity !== null
            ? (float) $this->delivered_quantity
            : round(max(0, (float) $this->collected_quantity - (float) $this->warehouse_quantity - (float) $this->died_quantity - (float) $this->given_back_quantity), 2);
    }

    /** What the vendor is paid for it: the agreed amount, else quantity x rate. */
    public function payableAmount(): float
    {
        return $this->guarantee_finished_at !== null && $this->agreed_amount !== null
            ? (float) $this->agreed_amount
            : round($this->payableQuantity() * (float) $this->rate, 2);
    }

    /** Planned cost: quantity x rate. */
    public function estimatedAmount(): float
    {
        return round((float) $this->quantity * (float) $this->rate, 2);
    }
}
