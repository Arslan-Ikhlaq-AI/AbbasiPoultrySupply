<?php

namespace App\Http\Requests;

use App\Enums\PoultryType;

/**
 * A trip is ended in one step. When something is still in the vehicle, "items"
 * says how much of each type really came off it in the warehouse; left out, it
 * all came back. The office may also end a trip that still has open work with
 * "take_back": that work goes back to "not given to anyone yet".
 */
class EndTripRequest extends UnloadRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'items' => ['sometimes', 'array', 'max:'.count(PoultryType::cases())],
            'take_back' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, float> poultry type => kg / pieces
     */
    public function quantities(): array
    {
        return $this->has('items') ? parent::quantities() : [];
    }

    public function takeBack(): bool
    {
        return $this->boolean('take_back');
    }
}
