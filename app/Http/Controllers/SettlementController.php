<?php

namespace App\Http\Controllers;

use App\Enums\SettlementKind;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Models\DaySettlement;
use App\Models\Trip;
use App\Services\CashService;
use App\Services\CollectionService;
use App\Services\MoneyService;
use App\Services\SettlementService;
use App\Services\StockService;
use App\Services\TripService;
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

    /**
     * "Close the day": the four things to finish a day, in order, each with its
     * state and one button to the place where it is done.
     */
    public function close(Request $request, CollectionService $collections, StockService $stock, TripService $tripService, CashService $cash, MoneyService $money): Response
    {
        $date = $this->dateFrom($request);
        $trips = Trip::query()->where('trip_date', $date)->get(['id', 'ended_at']);

        return Inertia::render('settlements/close', [
            ...$this->dateNav($date),
            'trips' => [
                'total' => $trips->count(),
                'ended' => $trips->whereNotNull('ended_at')->count(),
                // Nothing left to do on them: they can all end with one press.
                'ready' => $tripService->readyToEnd($date)->count(),
                // Types still counted on a vehicle of that day.
                'stock_out' => $stock->unsettledTripStock($date)->count(),
            ],
            'owed' => (float) ($collections->day($date)['totals']['day_outstanding'] ?? 0),
            'collection' => $this->collection($collections, $date),
            'driverSettled' => (bool) DaySettlement::for(SettlementKind::Driver, $date)?->isSettled(),
            'balance' => $cash->day($date),
            'accounts' => $money->accounts($date, $date),
            'accountSettled' => (bool) DaySettlement::for(SettlementKind::Account, $date)?->isSettled(),
        ]);
    }

    /**
     * Mark "Collect from customers" done for a day although some customers
     * paid only part (what is unpaid stays owed), or open it again.
     */
    public function collectionDone(Request $request, CollectionService $collections, SettlementService $settlements): RedirectResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);

        $amounts = $this->collection($collections, $data['date']);

        $settlements->closeCollection(
            $data['date'],
            $request->user(),
            ['to_receive' => $amounts['to_receive'], 'received' => $amounts['received'], 'owed' => $amounts['owed']],
            $data['note'] ?? null,
        );

        $this->toast($amounts['owed'] > 0
            ? __('Collection marked done. :amount still receivable stays under "Receivables".', ['amount' => 'Rs '.number_format($amounts['owed'])])
            : __('Collection marked done.'));

        return back();
    }

    public function collectionReopen(Request $request, SettlementService $settlements): RedirectResponse
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d']]);

        $settlements->unsettle(SettlementKind::Collection, $data['date'], $request->user());

        $this->toast(__('Collection step opened again.'));

        return back();
    }

    /**
     * The day's deliveries in money: what was to be received, what came in,
     * what is still owed, and whether a person marked the step done.
     *
     * @return array{to_receive: float, received: float, owed: float, marked_done: bool, marked_by: string|null, marked_at: string|null, note: string|null, owed_when_marked: float|null}
     */
    private function collection(CollectionService $collections, string $date): array
    {
        $totals = $collections->day($date)['totals'] ?? [];
        $received = round((float) ($totals['paid_driver'] ?? 0) + (float) ($totals['paid_office'] ?? 0) + (float) ($totals['paid_credit'] ?? 0), 2);
        $owed = round((float) ($totals['day_outstanding'] ?? 0), 2);
        $marked = DaySettlement::for(SettlementKind::Collection, $date);
        $done = (bool) $marked?->isSettled();

        return [
            'to_receive' => round($received + $owed, 2),
            'received' => $received,
            'owed' => $owed,
            'marked_done' => $done,
            'marked_by' => $done ? $marked->settler?->name : null,
            'marked_at' => $done ? $marked->settled_at?->toIso8601String() : null,
            'note' => $done ? $marked->note : null,
            'owed_when_marked' => $done ? (float) ($marked->snapshot['owed'] ?? 0) : null,
        ];
    }

    public function accounts(Request $request, SettlementService $settlements, CashService $cash): Response
    {
        return $this->page('settlements/accounts', SettlementKind::Account, $request, $settlements)
            // Always live, also on a settled day: an earlier day may still change it.
            ->with('balance', $cash->day(min($this->dateFrom($request), today()->toDateString())));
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
            // What the next day starts with: the calculated total cash, or the cash in hand.
            'carry' => ['nullable', 'in:total,cash'],
            'carry_amount' => ['nullable', 'required_if:carry,cash', 'numeric', 'min:0', 'max:999999999'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], ['carry_amount.required_if' => __('Type the cash in hand.')], [
            'handovers.*' => __('cash handed in'),
            'cash_counted' => __('cash counted'),
            'carry_amount' => __('cash in hand'),
        ]);

        $settlements->settle(
            $kind,
            $data['date'],
            $request->user(),
            $data['handovers'] ?? [],
            isset($data['cash_counted']) ? (float) $data['cash_counted'] : null,
            isset($data['note']) ? trim($data['note']) : null,
            ($data['carry'] ?? null) === 'cash' ? (float) $data['carry_amount'] : null,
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
