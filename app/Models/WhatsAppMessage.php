<?php

namespace App\Models;

use App\Enums\WhatsAppMessageStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string|null $wa_message_id
 * @property string $from_phone
 * @property string|null $contact_name
 * @property int|null $vendor_id
 * @property int|null $customer_id
 * @property string|null $kind rate|order
 * @property int|null $order_id
 * @property Carbon|null $resolved_at
 * @property string|null $body
 * @property string $source
 * @property WhatsAppMessageStatus $status
 * @property string|null $error
 * @property int|null $daily_rate_id
 * @property Carbon $received_at
 * @property Carbon|null $replied_at when our reply went out on WhatsApp
 */
#[Fillable([
    'wa_message_id', 'from_phone', 'contact_name', 'vendor_id', 'customer_id', 'body',
    'source', 'kind', 'status', 'error', 'daily_rate_id', 'order_id', 'received_at', 'resolved_at', 'replied_at',
])]
class WhatsAppMessage extends Model
{
    protected $table = 'whatsapp_messages';

    protected function casts(): array
    {
        return [
            'status' => WhatsAppMessageStatus::class,
            'received_at' => 'datetime',
            'resolved_at' => 'datetime',
            'replied_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Vendor, $this> */
    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    /** @return BelongsTo<Customer, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    /** @return BelongsTo<DailyRate, $this> */
    public function dailyRate(): BelongsTo
    {
        return $this->belongsTo(DailyRate::class);
    }
}
