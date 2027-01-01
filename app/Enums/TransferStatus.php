<?php

namespace App\Enums;

/** Birds going from one vehicle to another on the road. */
enum TransferStatus: string
{
    case Pending = 'pending';
    case Done = 'done';
    case Cancelled = 'cancelled';
}
