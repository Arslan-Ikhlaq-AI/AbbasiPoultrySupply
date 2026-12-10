<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * Where "/" (and a fresh login) takes each person: drivers to their tasks,
 * the accountant to yesterday's collection list, everyone else to the dashboard.
 */
class HomeController extends Controller
{
    public function __invoke(Request $request): RedirectResponse
    {
        return match ($request->user()?->role) {
            UserRole::Driver => redirect()->route('driver.index'),
            UserRole::Accountant => redirect()->route('collections.index'),
            default => redirect()->route('dashboard'),
        };
    }
}
