<?php

namespace App\Enums;

/** The two daily settlement reports. */
enum SettlementKind: string
{
    /** What each driver collected, delivered and handed in. */
    case Driver = 'driver';

    /** Everything that came in and went out of the business. */
    case Account = 'account';

    public function label(): string
    {
        return match ($this) {
            self::Driver => 'Driver settlement',
            self::Account => 'Account settlement',
        };
    }
}
