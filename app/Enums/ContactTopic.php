<?php

namespace App\Enums;

/** What a message from the website's contact form is about. */
enum ContactTopic: string
{
    case Wholesale = 'wholesale';
    case Shop = 'shop';
    case Other = 'other';

    public function label(): string
    {
        return match ($this) {
            self::Wholesale => 'Wholesale services',
            self::Shop => 'Our shops',
            self::Other => 'Something else',
        };
    }
}
