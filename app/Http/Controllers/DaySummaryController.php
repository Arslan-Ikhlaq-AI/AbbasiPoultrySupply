<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\DaySummaryService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Day by day summary: what was delivered (driver settlement) and what was
 * received (account settlement) on one day, with purchases, expenses and
 * profit, and every day of the month in a table. Read only: nothing is
 * settled here.
 */
class DaySummaryController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, DaySummaryService $summary): Response
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return Inertia::render('reports/daily', [
            ...$this->dateNav($date),
            ...$summary->day($date),
        ]);
    }
}
