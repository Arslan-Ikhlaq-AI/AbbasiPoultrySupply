<?php

namespace App\Http\Controllers;

use App\Enums\SettlementKind;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\SettlementService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The two end-of-day settlement reports: one for the drivers, one for the
 * whole business. Each day is shown one at a time, and can be settled
 * (closed off), unsettled to make changes, and settled again.
 */
class SettlementController extends Controller
{
    use WorksWithDates;

    public function drivers(Request $request, SettlementService $settlements): Response
    {
        return $this->page('settlements/drivers', SettlementKind::Driver, $request, $settlements);
    }

    public function accounts(Request $request, SettlementService $settlements): Response
    {
        return $this->page('settlements/accounts', SettlementKind::Account, $request, $settlements);
    }

    /**
     * Every trip (one vehicle with its drivers) over a few days: what went on
     * the vehicle, what each customer got, what is left and the money taken.
     * Today by default; tomorrow's planned trips can be looked at too.
     */
    public function trips(Request $request, SettlementService $settlements): Response
    {
        $from = $this->dateFrom($request, 'from');
        $to = max($from, $this->dateFrom($request, 'to', $from));

        // Keep a stray link from loading years of trips at once.
        if (Carbon::parse($from)->diffInDays(Carbon::parse($to)) > 62) {
            $to = Carbon::parse($from)->addDays(62)->toDateString();
        }

        return Inertia::render('settlements/trips', [
            'filters' => ['from' => $from, 'to' => $to],
            'today' => today()->toDateString(),
            ...$settlements->tripsBetween($from, $to),
        ]);
    }

    public function settle(Request $request, string $kind, SettlementService $settlements): RedirectResponse
    {
        $kind = SettlementKind::from($kind);

        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'handovers' => ['nullable', 'array'],
            'handovers.*' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'cash_counted' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], [], [
            'handovers.*' => __('cash handed in'),
            'cash_counted' => __('cash counted'),
        ]);

        $settlements->settle(
            $kind,
            $data['date'],
            $request->user(),
            $data['handovers'] ?? [],
            isset($data['cash_counted']) ? (float) $data['cash_counted'] : null,
            isset($data['note']) ? trim($data['note']) : null,
        );

        $this->toast(__(':report settled.', ['report' => __($kind->label())]));

        return back();
    }

    public function unsettle(Request $request, string $kind, SettlementService $settlements): RedirectResponse
    {
        $kind = SettlementKind::from($kind);
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d']]);

        $settlements->unsettle($kind, $data['date'], $request->user());

        $this->toast(__('Day opened again. Make your changes, then settle it again.'));

        return back();
    }

    private function page(string $component, SettlementKind $kind, Request $request, SettlementService $settlements): Response
    {
        $date = min($this->dateFrom($request), today()->toDateString());

        return Inertia::render($component, [
            ...$this->dateNav($date),
            ...$settlements->view($kind, $date),
        ]);
    }
}
