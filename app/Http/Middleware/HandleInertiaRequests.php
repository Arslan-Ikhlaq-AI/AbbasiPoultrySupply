<?php

namespace App\Http\Middleware;

use App\Models\ContactRequest;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'name' => config('app.name'),
            // true on the office computer that works without internet (shown beside the page title).
            'localCopy' => (bool) config('backup.local'),
            'auth' => [
                'user' => $request->user(),
                // Which parts of the app this person may open (drives the menu).
                'can' => [
                    'office' => (bool) $request->user()?->allowed('office'),
                    'operations' => (bool) $request->user()?->allowed('operations'),
                    'payments' => (bool) $request->user()?->allowed('payments'),
                    'reports' => (bool) $request->user()?->allowed('reports'),
                    'admin' => (bool) $request->user()?->allowed('admin'),
                    'driver' => $request->user()?->driver()->exists() ?? false,
                ],
            ],
            // The number beside "Website messages" in the menu. A menu number must never
            // stop a page from opening, so a problem here only goes to the log.
            'unansweredMessages' => fn () => $request->user()?->allowed('operations')
                ? rescue(fn () => ContactRequest::query()->waiting()->count(), 0)
                : 0,
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
        ];
    }
}
