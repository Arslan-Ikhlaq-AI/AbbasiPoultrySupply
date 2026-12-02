<?php

namespace App\Enums;

enum TripStatus: string
{
    case Planned = 'planned';
    case Dispatched = 'dispatched';
    case Completed = 'completed';
}
