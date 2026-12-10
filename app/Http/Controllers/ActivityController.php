<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Who did what: the audit log (owner only).
 */
class ActivityController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('activity/index', [
            'logs' => ActivityLog::query()->with('user:id,name')->latest('id')->limit(300)->get()
                ->map(fn (ActivityLog $log) => [
                    'id' => $log->id,
                    'action' => $log->action,
                    'description' => $log->description,
                    'user' => $log->user?->name,
                    'created_at' => $log->created_at?->toIso8601String(),
                ]),
        ]);
    }
}
