<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\CashService;
use App\Support\PdfDownload;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The cash of a day: the payments report, and the amounts typed in by hand.
 */
class CashController extends Controller
{
    use WorksWithDates;

    /**
     * The payments report: what came in from customers on the day, the
     * previous cash, the expenses and what the vendors were paid.
     */
    public function report(Request $request, CashService $cash): Response
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return Inertia::render('reports/payments', [
            ...$this->dateNav($date),
            'report' => $cash->report($date),
        ]);
    }

    /** Download the payments report of the day. */
    public function pdf(Request $request, CashService $cash): HttpResponse
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return PdfDownload::make('pdf.payments-report', ['date' => $date, 'report' => $cash->report($date)], __('Payments report'), "payments-{$date}.pdf");
    }

    /**
     * Type in the previous cash, today's cash or total cash. A field left
     * empty goes back to the calculated amount.
     */
    public function store(Request $request, CashService $cash): RedirectResponse
    {
        // Below zero when more was paid out than there was.
        $amount = ['sometimes', 'nullable', 'numeric', 'min:-999999999', 'max:999999999'];

        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'previous' => $amount,
            'today' => $amount,
            'total' => $amount,
            'note' => ['nullable', 'string', 'max:1000'],
        ], [], [
            'previous' => __('previous cash'),
            'today' => __('cash of the day'),
            'total' => __('total cash'),
        ]);

        $amounts = array_map(
            fn ($value) => $value === null ? null : (float) $value,
            array_intersect_key($data, array_flip(CashService::KINDS)),
        );

        $cash->set($data['date'], $amounts, isset($data['note']) ? trim($data['note']) : null, $request->user());

        $this->toast(__('Cash saved.'));

        return back();
    }
}
