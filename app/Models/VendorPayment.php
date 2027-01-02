<?php

namespace App\Models;

use App\Enums\PaymentMethod;
use App\Models\Concerns\HasBackupId;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Money we paid to a vendor.
 *
 * @property int $id
 * @property int $vendor_id
 * @property string $amount
 * @property string $paid_on
 * @property PaymentMethod $method
 * @property string|null $reference
 * @property string|null $note
 * @property int|null $created_by
 * @property Carbon|null $created_at
 */
#[Fillable(['vendor_id', 'amount', 'paid_on', 'method', 'reference', 'note', 'created_by'])]
class VendorPayment extends Model
{
    use HasBackupId;

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'method' => PaymentMethod::class];
    }

    /** @return BelongsTo<Vendor, $this> */
    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
