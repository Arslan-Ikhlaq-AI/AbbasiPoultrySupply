<?php

namespace App\Enums;

/**
 * Where a customer payment stands. Cash and mobile money are received at
 * once; a cheque (or a bank transfer not seen in the account yet) waits to
 * clear, and may bounce.
 */
enum ClearanceStatus: string
{
    /** The money is with us. */
    case Cleared = 'cleared';

    /** Counted as paid, but not in the account yet. */
    case Pending = 'pending';

    /** Never arrived: no longer counted, the customer owes it again. */
    case Bounced = 'bounced';

    public function label(): string
    {
        return match ($this) {
            self::Cleared => 'Received',
            self::Pending => 'Waiting to clear',
            self::Bounced => 'Bounced',
        };
    }

    /** What a new payment starts as when the cashier does not say. */
    public static function defaultFor(PaymentMethod $method): self
    {
        return $method === PaymentMethod::Cheque ? self::Pending : self::Cleared;
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
