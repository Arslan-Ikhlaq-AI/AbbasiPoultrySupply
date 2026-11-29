<?php

namespace App\Enums;

enum RateSource: string
{
    case Manual = 'manual';
    case WhatsApp = 'whatsapp';
}
