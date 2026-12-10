<?php

namespace App\Http\Resources;

use App\Models\Driver;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Driver
 */
class DriverResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'phone' => $this->phone,
            'phone_display' => $this->phoneDisplay(),
            'license_number' => $this->license_number,
            'notes' => $this->notes,
            'is_active' => $this->is_active,
            // The login used in the mobile app, when the driver has one.
            'login_email' => $this->whenLoaded('user', fn () => $this->user?->email),
            'has_login' => $this->user_id !== null,
        ];
    }
}
