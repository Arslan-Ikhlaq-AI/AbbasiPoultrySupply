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

    public function index(Request $request): Response
    {
        $date = $this->dateFrom($request);
        $day = Carbon::parse($date);
        $type = PoultryType::tryFrom((string) $request->query('type')) ?? PoultryType::Broiler;

        $allToday = DailyRate::query()->where('rate_date', $date)->get(['vendor_id', 'poultry_type']);

        // Lowest rate first: that's the vendor to buy from.
        $rates = DailyRate::query()
            ->with('vendor')
            ->where('rate_date', $date)
            ->where('poultry_type', $type)
            ->orderBy('rate')
            ->orderBy('updated_at')
            ->get();

        // Each vendor's most recent earlier rate for this type, to show the change.
        $previous = DailyRate::query()
            ->whereIn('vendor_id', $rates->pluck('vendor_id'))
            ->where('poultry_type', $type)
            ->where('rate_date', '<', $date)
            ->where('rate_date', '>=', $day->copy()->subDays(30)->toDateString())
            ->orderByDesc('rate_date')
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

        return Inertia::render('rates/index', [
            ...$this->dateNav($date),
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
                'average' => $values->isEmpty() ? null : round($values->avg(), 2),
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
        );

        $this->toast(__('Rate saved for :name.', ['name' => $rate->vendor->name]));

        return to_route('rates.index', $this->query($rate));
    }

    /** Tick or untick "buy from this vendor today". */
    public function select(Request $request, DailyRate $rate, RateService $rates): RedirectResponse
    {
        $rates->select($rate, $request->boolean('selected', ! $rate->is_selected));

        $this->toast($rate->is_selected ? __(':name chosen for today.', ['name' => $rate->vendor->name]) : __(':name removed from today\'s choice.', ['name' => $rate->vendor->name]));

        return to_route('rates.index', $this->query($rate));
    }

    public function destroy(DailyRate $rate): RedirectResponse
    {
        $query = $this->query($rate);
        $rate->delete();

        $this->toast(__('Rate removed.'));

        return to_route('rates.index', $query);
    }

    /**
     * @return array<string, string>
     */
    private function query(DailyRate $rate): array
    {
        return $rate->poultry_type === PoultryType::Broiler
            ? ['date' => $rate->rate_date]
            : ['date' => $rate->rate_date, 'type' => $rate->poultry_type->value];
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
        ];
    }
}
