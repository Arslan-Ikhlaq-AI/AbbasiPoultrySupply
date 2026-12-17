<?php

namespace App\Http\Resources;

use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * A customer as a stop on the usual delivery route.
 *
 * @mixin Customer
 */
class RouteStopResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'area' => $this->area,
            'address' => $this->address,
            // 1 = visited first; null = not on the route yet.
            'route_position' => $this->route_position,
        ];
    }
}
