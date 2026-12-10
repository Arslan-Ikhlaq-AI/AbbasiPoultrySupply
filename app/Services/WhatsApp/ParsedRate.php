<?php

namespace App\Services\WhatsApp;

use App\Enums\PoultryType;
use App\Support\Farm;

final readonly class ParsedRate
{
    /**
     * @param  float  $rate  Rs per kg, or per piece for PoultryType::Layer
     */
    public function __construct(
        public float $rate,
        public ?int $quantity = null,
        public ?string $note = null,
        public PoultryType $type = PoultryType::Broiler,
        /** Where to collect, when the message says; null keeps the farm already saved. */
        public ?Farm $farm = null,
    ) {}
}
