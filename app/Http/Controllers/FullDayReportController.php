<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\CashService;
use App\Services\DaySheetService;
use App\Support\PdfDownload;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Payments and summary: the day by day summary on top and the payments report
 * of the same day below it. Both also exist on their own (DaySheetController
 * and CashController); the figures come from the same services.
 */
class FullDayReportController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, DaySheetService $sheets, CashService $cash): Response
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return Inertia::render('reports/full-day', [
            ...$this->dateNav($date),
            'sheet' => $sheets->day($date),
            'report' => $cash->report($date),
        ]);
    }

    /**
     * Download one day, or (?month=1) every day of its month on which something
     * was bought, delivered, spent or paid. Every day starts on a new page.
     */
    public function pdf(Request $request, DaySheetService $sheets, CashService $cash): HttpResponse
    {
        $date = min($this->dateFrom($request), today()->toDateString());
        $both = fn (array $sheet): array => ['date' => $sheet['date'], 'sheet' => $sheet, 'report' => $cash->report($sheet['date'])];
        $days = [];
        $name = "payments-summary-{$date}.pdf";

        if ($request->boolean('month')) {
            $day = Carbon::parse($date);
            $days = array_values(array_filter(
                array_map($both, $sheets->sheets($day->copy()->startOfMonth()->toDateString(), min($day->copy()->endOfMonth()->toDateString(), today()->toDateString()))),
                fn (array $one) => ! $one['sheet']['is_empty'] || $one['report']['customers'] !== [] || $one['report']['vendors'] !== [],
            ));
            $name = 'payments-summary-'.$day->format('Y-m').'.pdf';
        }

        return PdfDownload::make('pdf.full-day', ['days' => $days ?: [$both($sheets->day($date))]], __('Payments and summary'), $name);
    }
}
