<?php

namespace App\Enums;

enum OrderStatus: string
{
    /** Came from WhatsApp or the website and a person must check it first. */
    case NeedsConfirmation = 'needs_confirmation';
    case Pending = 'pending';
    /** The birds for this order have been collected from the vendor. */
    case Collected = 'collected';
    case InTransit = 'in_transit';
    case Delivered = 'delivered';
    case PartiallyDelivered = 'partially_delivered';
    case Failed = 'failed';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::NeedsConfirmation => 'Needs checking',
            self::Pending => 'Pending',
            self::Collected => 'Collected from vendor',
            self::InTransit => 'On the way',
            self::Delivered => 'Delivered',
            self::PartiallyDelivered => 'Partly delivered',
            self::Failed => 'Delivery failed',
            self::Cancelled => 'Cancelled',
        };
    }

    /** Still to be delivered. */
    public function isOpen(): bool
    {
        return in_array($this, self::open(), true);
    }

    /** Something was handed to the customer, so money is owed. */
    public function isDelivered(): bool
    {
        return $this === self::Delivered || $this === self::PartiallyDelivered;
    }

    /**
     * @return list<self>
     */
    public static function open(): array
    {
        return [self::NeedsConfirmation, self::Pending, self::Collected, self::InTransit];
    }

    /**
     * @return list<self>
     */
    public static function delivered(): array
    {
        return [self::Delivered, self::PartiallyDelivered];
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
