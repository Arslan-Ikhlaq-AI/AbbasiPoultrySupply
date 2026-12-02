<?php

namespace App\Enums;

/** One line of a purchase plan: something to collect from a vendor. */
enum PickupStatus: string
{
    case Pending = 'pending';
    case Collected = 'collected';
    case Cancelled = 'cancelled';
}
