<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets in only our public website, which sends WEBSITE_API_KEY as its bearer token.
 * While no key is set, nobody gets in.
 */
class EnsureRequestIsFromWebsite
{
    public function handle(Request $request, Closure $next): Response
    {
        $key = (string) config('services.website.key');

        if ($key === '' || ! hash_equals($key, (string) $request->bearerToken())) {
            abort(401, 'Unauthenticated.');
        }

        return $next($request);
    }
}
