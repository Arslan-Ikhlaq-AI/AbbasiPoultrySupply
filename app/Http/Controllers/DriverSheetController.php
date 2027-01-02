<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\DriverSheetService;
use App\Support\PdfDownload;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** The driver's work of a day as a PDF, to use when there is no internet. */
class DriverSheetController extends Controller
{
    use WorksWithDates;

    /** Every driver, each trip from its own page. */
    public function day(Request $request, DriverSheetService $sheets): Response
    {
        return $this->pdf($sheets->day($this->dateFrom($request)));
    }

    /** The driver who is logged in: only their own trips. */
    public function mine(Request $request, DriverSheetService $sheets): Response
    {
        return $this->pdf($sheets->forDriver($request->user()?->driver, $this->dateFrom($request)));
    }

    /** @param  array<string, mixed>  $sheet */
    private function pdf(array $sheet): Response
    {
        return PdfDownload::make('pdf.driver-sheets', $sheet, __('Driver delivery list'), "driver-delivery-{$sheet['date']}.pdf");
    }
}
