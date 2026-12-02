<?php

namespace App\Enums;

enum PurchaseKind: string
{
    /** Collected by a driver for same-day delivery (from the purchase plan). */
    case Daily = 'daily';

    /** Bought straight into the warehouse (Ramadan, special days). */
    case Stocking = 'stocking';
}
