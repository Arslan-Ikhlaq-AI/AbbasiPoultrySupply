<?php

namespace App\Http\Controllers;

use App\Enums\RateSource;
use App\Http\Requests\DailyRateRequest;
use App\Models\DailyRate;
use App\Models\Vendor;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

class DailyRateController extends Controller
{
    public function index(Request $request): Response
    {
        $date = $this->resolveDate($request->query('date'));
        $day = Carbon::parse($date);

        // Lowest rate first: that's the vendor to buy from.
        $rates = DailyRate::query()
            ->with('vendor')
            ->where('rate_date', $date)
            ->orderBy('rate')
            ->orderBy('updated_at')
            ->get();

        // Each vendor's most recent earlier rate, to show the change.
        $previous = DailyRate::query()
            ->whereIn('vendor_id', $rates->pluck('vendor_id'))
            ->where('rate_date', '<', $date)
            ->where('rate_date', '>=', $day->copy()->subDays(30)->toDateString())
            ->orderByDesc('rate_date')
            ->get()
            ->unique('vendor_id')
            ->keyBy('vendor_id');

        $activeVendors = Vendor::query()->active()->orderBy('name')->get();
        $pending = $activeVendors->whereNotIn('id', $rates->pluck('vendor_id'))->values();
        $values = $rates->map(fn (DailyRate $r) => (float) $r->rate);

        return Inertia::render('rates/index', [
            'date' => $date,
            'today' => today()->toDateString(),
            'prevDate' => $day->copy()->subDay()->toDateString(),
            'nextDate' => $day->copy()->addDay()->toDateString(),
            'rates' => $rates->map(fn (DailyRate $rate) => [
                'id' => $rate->id,
                'rate' => (float) $rate->rate,
                'previous_rate' => isset($previous[$rate->vendor_id]) ? (float) $previous[$rate->vendor_id]->rate : null,
                'quantity' => $rate->quantity,
                'note' => $rate->note,
                'source' => $rate->source->value,
                'updated_at' => $rate->updated_at?->toIso8601String(),
                'vendor' => $this->vendorData($rate->vendor),
            ])->values(),
            'pending' => $pending->map(fn (Vendor $vendor) => $this->vendorData($vendor)),
            'vendors' => $activeVendors->map(fn (Vendor $vendor) => [
                'id' => $vendor->id,
                'name' => $vendor->name,
            ])->values(),
            'summary' => [
                'lowest' => $values->min(),
                'highest' => $values->max(),
                'average' => $values->isEmpty() ? null : round($values->avg(), 2),
                'reported' => $rates->count(),
                'active_vendors' => $activeVendors->count(),
            ],
        ]);
    }

    /**
     * Create or replace a vendor's rate for a day.
     */
    public function store(DailyRateRequest $request): RedirectResponse
    {
        $data = $request->validated();

        $rate = DailyRate::updateOrCreate(
            ['vendor_id' => $data['vendor_id'], 'rate_date' => $data['rate_date']],
            [
                'rate' => $data['rate'],
                'quantity' => $data['quantity'] ?? null,
                'note' => $data['note'] ?? null,
                'source' => RateSource::Manual,
                'recorded_by' => $request->user()?->id,
            ],
        );

        Inertia::flash('toast', ['type' => 'success', 'message' => "Rate saved for {$rate->vendor->name}."]);

        return to_route('rates.index', ['date' => $rate->rate_date]);
    }

    public function destroy(DailyRate $rate): RedirectResponse
    {
        $date = $rate->rate_date;
        $rate->delete();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Rate removed.']);

        return to_route('rates.index', ['date' => $date]);
    }

    private function resolveDate(mixed $value): string
    {
        if (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            try {
                return Carbon::createFromFormat('Y-m-d', $value)->toDateString();
            } catch (Throwable) {
                // Fall through to today.
            }
        }

        return today()->toDateString();
    }

    /**
     * @return array<string, mixed>
     */
    private function vendorData(Vendor $vendor): array
    {
        return [
            'id' => $vendor->id,
            'name' => $vendor->name,
            'contact_person' => $vendor->contact_person,
            'phone' => $vendor->phone,
            'phone_display' => $vendor->phoneDisplay(),
            'location' => $vendor->location,
        ];
    }
}
