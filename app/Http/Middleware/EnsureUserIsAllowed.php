<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Role check for a group of routes: `->middleware('allow:operations')`.
 * See UserRole::abilities() for what each role may do.
 */
class EnsureUserIsAllowed
{
    public function handle(Request $request, Closure $next, string ...$abilities): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->is_active) {
            abort(403, __('This account has been switched off.'));
        }

        foreach ($abilities as $ability) {
            if ($user->allowed($ability)) {
                return $next($request);
            }
        }

        // Drivers who open the office pages are sent to their own screen.
        if ($user->role === UserRole::Driver && ! $request->expectsJson() && ! $request->is('api/*')) {
            return redirect()->route('driver.index');
        }

        abort(403, __('You are not allowed to do this.'));
    }
}
