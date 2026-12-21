<?php

namespace App\Http\Controllers;

use App\Services\DashboardService;
use App\Services\DaySummaryService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * "Today": the daily checklist and the numbers that matter right now.
 */
class DashboardController extends Controller
{
    public function __invoke(Request $request, DashboardService $dashboard, DaySummaryService $summary): Response
    {
        return Inertia::render('dashboard', [
            ...$dashboard->today(),
            // Today's selling rate and today's drivers, set at the top of the page.
            'setup' => $dashboard->setup(),
            // Previous amount + today's profit = what we have now.
            'balance' => $summary->balance(today()->toDateString()),
            // Only loaded when "Rate history" is opened.
            'rate_history' => Inertia::optional(fn () => $dashboard->rateHistory($request->string('history')->toString() ?: null)),
        ]);
    }
}
