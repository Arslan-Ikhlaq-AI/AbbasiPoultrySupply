<?php

namespace App\Enums;

enum RateSource: string
{
    case Manual = 'manual';
    case WhatsApp = 'whatsapp';
    /** The vendor filled in their own rate form link. */
    case Form = 'form';
}
