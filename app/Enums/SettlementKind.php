<?php

namespace App\Enums;

/** The daily settlement reports, and the steps of closing a day that are marked done. */
enum SettlementKind: string
{
    /** What each driver collected, delivered and handed in. */
    case Driver = 'driver';

    /** Everything that came in and went out of the business. */
    case Account = 'account';

    /**
     * "Collect from customers" marked done although some customers paid only
     * part: what is still unpaid stays under "Receivables".
     */
    case Collection = 'collection';

    public function label(): string
    {
        return match ($this) {
            self::Driver => 'Driver settlement',
            self::Account => 'Account settlement',
            self::Collection => 'Customer collection',
        };
    }
}
