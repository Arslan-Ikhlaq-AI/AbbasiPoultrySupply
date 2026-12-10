<?php

namespace App\Support;

use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

/**
 * Audit log: one line per important action, with who did it.
 */
class Activity
{
    /**
     * @param  array<string, mixed>  $properties
     */
    public static function log(string $action, string $description, ?Model $subject = null, array $properties = [], ?User $user = null): void
    {
        ActivityLog::create([
            'user_id' => $user->id ?? Auth::id(),
            'action' => $action,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'description' => Str::limit($description, 480),
            'properties' => $properties === [] ? null : $properties,
            'created_at' => now(),
        ]);
    }
}
