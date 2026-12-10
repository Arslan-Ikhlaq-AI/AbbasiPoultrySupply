<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\App;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * Applies the language picked in the top bar (kept in the "locale" cookie).
 */
class SetLocale
{
    /** @var list<string> */
    public const SUPPORTED = ['en', 'ur'];

    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $locale = $request->cookie('locale');

        if (is_string($locale) && in_array($locale, self::SUPPORTED, true)) {
            App::setLocale($locale);
        }

        // The browser picks its language from <html lang>; the server-side
        // renderer has no page to read it from and would answer in English.
        Inertia::disableSsr(fn () => App::getLocale() !== 'en');

        return $next($request);
    }

    public static function direction(): string
    {
        return App::getLocale() === 'ur' ? 'rtl' : 'ltr';
    }
}
