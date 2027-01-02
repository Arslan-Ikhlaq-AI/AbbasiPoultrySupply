<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\CollectionService;
use App\Support\PdfDownload;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The accountant's daily collection list: one day's deliveries, customer by
 * customer, with what was paid to the driver and what is still due, then
 * every other customer who still owes. Opens on yesterday.
 *
 * Collecting posts to PaymentController::store, like every other payment.
 */
class CollectionController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, CollectionService $collections): Response
    {
        $date = min(
            $this->dateFrom($request, 'date', today()->subDay()->toDateString()),
            today()->toDateString(),
        );

        return Inertia::render('collections/index', [
            ...$this->dateNav($date),
            'yesterday' => today()->subDay()->toDateString(),
            ...$collections->day($date),
            'methods' => collect(PaymentMethod::cases())->map(fn (PaymentMethod $m) => ['value' => $m->value, 'label' => $m->label()]),
        ]);
    }

    /**
     * The same list on paper, for when there is no internet. Made before the
     * drivers go out it also has what is still to be delivered that day.
     */
    public function pdf(Request $request, CollectionService $collections): HttpResponse
    {
        $date = $this->dateFrom($request);

        return PdfDownload::make('pdf.collections', $collections->sheet($date), __('Munshi collection list'), "munshi-collection-{$date}.pdf");
    }
}
