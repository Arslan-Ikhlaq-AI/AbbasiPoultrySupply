<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class DeliveryRouteRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            // Every customer on the route, first stop first. Empty = nobody is on it.
            'customer_ids' => ['present', 'array'],
            'customer_ids.*' => ['integer', 'distinct'],
            'removed_ids' => ['sometimes', 'array'],
            'removed_ids.*' => ['integer'],
        ];
    }

    /**
     * @return list<int>
     */
    public function ids(string $field): array
    {
        return array_values(array_map(intval(...), $this->validated($field) ?? []));
    }
}
