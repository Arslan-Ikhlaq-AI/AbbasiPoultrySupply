<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\DailyRateRequest;
use App\Http\Resources\RateResource;
use App\Models\DailyRate;
use App\Models\Vendor;
use App\Services\RateService;
use App\Support\Farm;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

class DailyRateController extends Controller
{
    use WorksWithDates;

    /**
     * One day's vendor rates. ?by=settlement lists the rates that settle on the
     * day (what the purchase plan and reports use); otherwise the rates given on it.
     */
    public function index(Request $request): Response
    {
        $date = $this->dateFrom($request);
        $day = Carbon::parse($date);
        $type = PoultryType::tryFrom((string) $request->query('type')) ?? PoultryType::Broiler;
        $by = $this->view($request);
        $column = $by === 'settlement' ? 'settlement_date' : 'rate_date';

        $allToday = DailyRate::query()->where($column, $date)->get(['vendor_id', 'poultry_type', 'is_selected', 'settlement_date']);

        // Lowest rate first: that's the vendor to buy from.
        $rates = DailyRate::query()
            ->with('vendor')
            ->where($column, $date)
            ->where('poultry_type', $type)
            ->orderBy('rate')
            ->orderBy('updated_at')
            ->get();

        // Each vendor's most recent earlier rate for this type, to show the change.
        $previous = DailyRate::query()
            ->whereIn('vendor_id', $rates->pluck('vendor_id'))
            ->where('poultry_type', $type)
            ->where($column, '<', $date)
            ->where($column, '>=', $day->copy()->subDays(30)->toDateString())
            ->orderByDesc($column)
            ->get()
            ->unique('vendor_id')
            ->keyBy('vendor_id');

        $activeVendors = Vendor::query()->active()->orderBy('name')->get();
        // "Still to call": active vendors who have not sent any rate today.
        $pending = $activeVendors->whereNotIn('id', $allToday->pluck('vendor_id'))->values();
        $values = $rates->map(fn (DailyRate $r) => (float) $r->rate);

        // Each vendor's most recent farm (up to this day), to fill the rate form.
        $lastFarms = DailyRate::query()
            ->where('rate_date', '<=', $date)
            ->where('rate_date', '>=', $day->copy()->subDays(90)->toDateString())
            ->where(fn ($q) => $q->whereNotNull('farm_name')->orWhereNotNull('farm_address')->orWhereNotNull('farm_phone'))
            ->orderByDesc('rate_date')
            ->orderByDesc('updated_at')
            ->get(['vendor_id', 'farm_name', 'farm_address', 'farm_phone'])
            ->unique('vendor_id')
            ->keyBy('vendor_id');

        // The day to plan the purchase for: this day when looking by settlement, else
        // the day the chosen rates settle (normally tomorrow).
        $planDate = $by === 'settlement'
            ? $date
            : ($allToday->where('poultry_type', $type)->firstWhere('is_selected', true)?->settlement_date
                ?? DailyRate::defaultSettlementDate($date));

        return Inertia::render('rates/index', [
            ...$this->dateNav($date),
            'by' => $by,
            'planDate' => $planDate,
            'type' => $type->value,
            'typeCounts' => collect(PoultryType::cases())->mapWithKeys(fn (PoultryType $t) => [
                $t->value => $allToday->where('poultry_type', $t)->count(),
            ]),
            'rates' => $rates->map(fn (DailyRate $rate) => [
                ...(new RateResource($rate))->resolve($request),
                'previous_rate' => isset($previous[$rate->vendor_id]) ? (float) $previous[$rate->vendor_id]->rate : null,
            ])->values(),
            'pending' => $pending->map(fn (Vendor $vendor) => $this->vendorData($vendor)),
            'vendors' => $activeVendors->map(fn (Vendor $vendor) => [
                'id' => $vendor->id,
                'name' => $vendor->name,
                // Offered again in the rate form: vendors often send us to the same farm.
                'farm' => isset($lastFarms[$vendor->id]) ? Farm::of($lastFarms[$vendor->id])->toArray() : null,
            ])->values(),
            'summary' => [
                'lowest' => $values->min(),
                'highest' => $values->max(),
                'average' => $values->isEmpty() ? null : round($values->avg(), 4),
                'reported' => $rates->count(),
                'selected' => $rates->where('is_selected', true)->count(),
                'active_vendors' => $activeVendors->count(),
            ],
        ]);
    }

    /**
     * Create or replace a vendor's rate for a day and poultry type.
     */
    public function store(DailyRateRequest $request, RateService $rates): RedirectResponse
    {
        $data = $request->validated();

        $rate = $rates->record(
            $this->one(Vendor::class, $data['vendor_id']),
            $request->poultryType(),
            $data['rate_date'],
            $request->rate(),
            isset($data['quantity']) ? (int) $data['quantity'] : null,
            $data['note'] ?? null,
            by: $request->user(),
            farm: $request->farm(),
            settlementDate: $request->settlementDate(),
            replacing: $request->filled('replacing_id') ? DailyRate::find($request->integer('replacing_id')) : null,
        );

        $this->toast(__('Rate saved for :name (settles :date).', [
            'name' => $rate->vendor->name,
            'date' => Carbon::parse($rate->settlement_date)->format('D j M'),
        ]));

        return to_route('rates.index', $this->query($rate, $this->view($request)));
    }

    /** Tick or untick "buy from this vendor today". */
    public function select(Request $request, DailyRate $rate, RateService $rates): RedirectResponse
    {
        $rates->select($rate, $request->boolean('selected', ! $rate->is_selected));

        $this->toast($rate->is_selected ? __(':name chosen for today.', ['name' => $rate->vendor->name]) : __(':name removed from today\'s choice.', ['name' => $rate->vendor->name]));

        return back();
    }

    public function destroy(DailyRate $rate): RedirectResponse
    {
        $rate->delete();

        $this->toast(__('Rate removed.'));

        return back();
    }

    /** "given" (by the day the vendor gave the rate) or "settlement" (by the day we buy at it). */
    private function view(Request $request): string
    {
        return in_array($request->input('by'), ['settlement'], true) ? 'settlement' : 'given';
    }

    /**
     * The rates page that shows $rate, in the view the person was using.
     *
     * @return array<string, string>
     */
    private function query(DailyRate $rate, string $by = 'given'): array
    {
        return array_filter([
            'date' => $by === 'settlement' ? $rate->settlement_date : $rate->rate_date,
            'type' => $rate->poultry_type === PoultryType::Broiler ? null : $rate->poultry_type->value,
            'by' => $by === 'settlement' ? 'settlement' : null,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function vendorData(Vendor $vendor): array
    {
        return [
            'id' => $vendor->id,
            'name' => $vendor->name,
            'kind' => $vendor->kind,
            'contact_person' => $vendor->contact_person,
            'phone' => $vendor->phone,
            'phone_display' => $vendor->phoneDisplay(),
            'location' => $vendor->location,
            // The vendor's own rate form, sent with the WhatsApp reminder.
            'form_url' => $vendor->formUrl(),
        ];
    }
}
