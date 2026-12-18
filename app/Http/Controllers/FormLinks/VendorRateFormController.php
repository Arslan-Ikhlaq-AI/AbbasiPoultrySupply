<?php

namespace App\Http\Controllers\FormLinks;

use App\Enums\PoultryType;
use App\Enums\RateSource;
use App\Http\Controllers\Controller;
use App\Models\DailyRate;
use App\Models\Vendor;
use App\Services\RateService;
use App\Support\Farm;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * A vendor's own rate form (/rate/{token}), opened from a link we send them on
 * WhatsApp. No login: the secret link says who the vendor is. It saves the
 * same daily rate as a WhatsApp rate message or the office typing it in.
 * One rate per day: sending again for the same day changes what they sent.
 */
class VendorRateFormController extends Controller
{
    /** How many days ahead a vendor may give a rate for. */
    public const DAYS_AHEAD = 7;

    public function show(string $token): Response
    {
        $vendor = $this->vendor($token);
        $today = today()->toDateString();

        // Where they sent us last time, to fill the farm fields.
        $lastFarm = $vendor->rates()
            ->where(fn ($q) => $q->whereNotNull('farm_name')->orWhereNotNull('farm_address')->orWhereNotNull('farm_phone'))
            ->orderByDesc('rate_date')
            ->orderByDesc('updated_at')
            ->first();

        // What they have already sent for today and the coming days.
        $sent = $vendor->rates()
            ->where('settlement_date', '>=', $today)
            ->orderBy('settlement_date')
            ->orderBy('poultry_type')
            ->get();

        return Inertia::render('public/vendor-rate', [
            'token' => $token,
            'vendor' => ['name' => $vendor->name],
            'today' => $today,
            'defaultDate' => DailyRate::defaultSettlementDate($today),
            'maxDate' => today()->addDays(self::DAYS_AHEAD)->toDateString(),
            'farm' => $lastFarm ? Farm::of($lastFarm)->toArray() : null,
            'sent' => $sent->map(fn (DailyRate $rate) => [
                'date' => $rate->settlement_date,
                'poultry_type' => $rate->poultry_type->value,
                'rate' => (float) $rate->rate,
                // As typed in the form: broiler per maund, breeder per kg, layer per piece.
                'trade_rate' => $rate->poultry_type->rateToTrade($rate->rate),
                'quantity' => $rate->quantity,
                'farm' => Farm::of($rate)->toArray(),
            ])->values(),
        ]);
    }

    public function store(Request $request, string $token, RateService $rates): RedirectResponse
    {
        $vendor = $this->vendor($token);

        $data = $request->validate([
            // The day we buy at this rate (normally tomorrow).
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:+'.self::DAYS_AHEAD.' days'],
            // Each rate in the unit vendors quote it: broiler per maund, breeder per kg, layer per piece.
            'rates' => ['required', 'array', $this->atLeastOne('rate', __('Enter at least one rate.'))],
            'rates.*.rate' => ['nullable', 'numeric', 'min:1', 'max:10000000'],
            'rates.*.quantity' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'farm_name' => ['required', 'string', 'max:120'],
            'farm_address' => ['required', 'string', 'max:255'],
            'farm_phone' => ['nullable', 'string', 'max:30'],
            'note' => ['nullable', 'string', 'max:500'],
        ], attributes: [
            'farm_name' => __('farm name'),
            'farm_address' => __('farm address'),
            'farm_phone' => __('farm contact number'),
        ]);

        $given = collect(PoultryType::cases())
            ->filter(fn (PoultryType $type) => filled($data['rates'][$type->value]['rate'] ?? null));

        $farm = Farm::from($data['farm_name'], $data['farm_address'], $data['farm_phone'] ?? null);

        foreach ($given as $type) {
            $row = $data['rates'][$type->value];

            $rates->record(
                $vendor,
                $type,
                today()->toDateString(),
                $type->rateToBase((float) $row['rate'], $type->tradeUnit()),
                isset($row['quantity']) ? (int) $row['quantity'] : null,
                $data['note'] ?? null,
                RateSource::Form,
                farm: $farm,
                settlementDate: $data['date'],
            );
        }

        // A type they cleared from that day's rate is taken off, unless we already chose to buy it.
        $vendor->rates()
            ->where('settlement_date', $data['date'])
            ->whereNotIn('poultry_type', $given->map(fn (PoultryType $type) => $type->value)->values())
            ->where('is_selected', false)
            ->get()
            ->each->delete();

        $this->toast(__('Thank you! Your rate for :date is saved.', [
            'date' => Carbon::parse($data['date'])->format('D j M'),
        ]));

        return to_route('vendor-form.show', $token);
    }

    /** At least one poultry type has a rate filled in. */
    private function atLeastOne(string $key, string $message): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) use ($key, $message): void {
            $any = collect(PoultryType::cases())->contains(fn (PoultryType $type) => filled($value[$type->value][$key] ?? null));

            if (! $any) {
                $fail($message);
            }
        };
    }

    /** The active vendor this link belongs to; an old or wrong link is "not found". */
    private function vendor(string $token): Vendor
    {
        return Vendor::query()->where('form_token', $token)->where('is_active', true)->firstOrFail();
    }
}
