<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\CollectionService;
use Illuminate\Http\Request;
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
}
