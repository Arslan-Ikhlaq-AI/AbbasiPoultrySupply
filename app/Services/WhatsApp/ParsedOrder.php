<?php

namespace App\Services\WhatsApp;

use App\Enums\PoultryType;

final readonly class ParsedOrder
{
    /**
     * @param  non-empty-list<array{poultry_type: PoultryType, quantity: float}>  $items  quantities in kg / pieces
     * @param  bool  $tomorrow  the customer asked for delivery tomorrow ("kal")
     */
    public function __construct(
        public array $items,
        public bool $tomorrow = false,
    ) {}
}
