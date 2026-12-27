<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\DaySheetService;
use App\Support\PdfDownload;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Day by day summary: one simple sheet per day, on the screen and as a PDF.
 */
class DaySheetController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, DaySheetService $sheets): Response
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return Inertia::render('reports/day', [
            ...$this->dateNav($date),
            'sheet' => $sheets->day($date),
        ]);
    }

    /**
     * Download the sheet of one day, or (?month=1) of every day of its month
     * on which something happened, each day on its own page.
     */
    public function pdf(Request $request, DaySheetService $sheets): HttpResponse
    {
        $date = min($this->dateFrom($request), today()->toDateString());
        $pages = [];
        $name = "day-summary-{$date}.pdf";

        if ($request->boolean('month')) {
            $day = Carbon::parse($date);
            $pages = array_values(array_filter(
                $sheets->sheets($day->copy()->startOfMonth()->toDateString(), min($day->copy()->endOfMonth()->toDateString(), today()->toDateString())),
                fn (array $sheet) => ! $sheet['is_empty'],
            ));
            $name = 'day-summary-'.$day->format('Y-m').'.pdf';
        }

        return PdfDownload::make('pdf.day-sheets', ['sheets' => $pages ?: [$sheets->day($date)]], __('Day by day summary'), $name);
    }
}
