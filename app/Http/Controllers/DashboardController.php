<?php

namespace App\Http\Controllers;

use App\Services\CashService;
use App\Services\DashboardService;
use App\Services\MoneyService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * "Today": the daily checklist and the numbers that matter right now.
 */
class DashboardController extends Controller
{
    public function __invoke(Request $request, DashboardService $dashboard, CashService $cash, MoneyService $money): Response
    {
        return Inertia::render('dashboard', [
            ...$dashboard->today(),
            // Today's selling rate and today's drivers, set at the top of the page.
            'setup' => $dashboard->setup(),
            // Previous amount + today's profit = what we have now.
            'balance' => $cash->day(today()->toDateString()),
            // The same money by where it is: cash, Easypaisa, JazzCash, bank.
            'accounts' => $money->accounts(today()->toDateString(), today()->toDateString()),
            // Only loaded when "Rate history" is opened.
            'rate_history' => Inertia::optional(fn () => $dashboard->rateHistory($request->string('history')->toString() ?: null)),
        ]);
    }
}
