<?php

namespace App\Services\WhatsApp;

final readonly class ParsedRate
{
    public function __construct(
        public float $rate,
        public ?int $quantity = null,
        public ?string $note = null,
    ) {}
}
