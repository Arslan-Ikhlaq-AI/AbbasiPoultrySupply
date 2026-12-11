<?php

namespace App\Http\Controllers\Api;

use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Controllers\Controller;
use App\Http\Requests\DailyRateRequest;
use App\Http\Resources\RateResource;
use App\Models\DailyRate;
use App\Models\Vendor;
use App\Services\RateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class RateController extends Controller
{
    use WorksWithDates;

    /** GET /rates?date=&type=&vendor_id=&by=settlement  (cheapest first; by=settlement: rates that settle on the date) */
    public function index(Request $request): AnonymousResourceCollection
    {
        return RateResource::collection(
            DailyRate::query()
                ->with('vendor')
                ->where($this->dateColumn($request), $this->dateFrom($request))
                ->when(PoultryType::tryFrom((string) $request->query('type')), fn ($q, $type) => $q->where('poultry_type', $type))
                ->when($request->integer('vendor_id'), fn ($q, $id) => $q->where('vendor_id', $id))
                ->orderBy('poultry_type')
                ->orderBy('rate')
                ->get(),
        );
    }

    /** GET /rates/compare?date=&by=settlement  Rates side by side for each poultry type, with the cheapest marked. */
    public function compare(Request $request): JsonResponse
    {
        $date = $this->dateFrom($request);
        $rates = DailyRate::query()->with('vendor')->where($this->dateColumn($request), $date)->orderBy('rate')->get();

        return response()->json(['data' => [
            'date' => $date,
            'types' => collect(PoultryType::cases())->map(function (PoultryType $type) use ($rates, $request): array {
                $ofType = $rates->where('poultry_type', $type)->values();
                $values = $ofType->map(fn (DailyRate $r) => (float) $r->rate);

                return [
                    'poultry_type' => $type->value,
                    'unit' => $type->baseUnit()->value,
                    'lowest' => $values->min(),
                    'highest' => $values->max(),
                    'average' => $values->isEmpty() ? null : round((float) $values->avg(), 2),
                    'rates' => RateResource::collection($ofType)->resolve($request),
                ];
            }),
        ]]);
    }

    /** GET /rates/history?vendor_id=&type=&days=30 */
    public function history(Request $request): AnonymousResourceCollection
    {
        $days = min(365, max(1, $request->integer('days', 30)));

        return RateResource::collection(
            DailyRate::query()
                ->with('vendor')
                ->where('rate_date', '>=', today()->subDays($days)->toDateString())
                ->when($request->integer('vendor_id'), fn ($q, $id) => $q->where('vendor_id', $id))
                ->when(PoultryType::tryFrom((string) $request->query('type')), fn ($q, $type) => $q->where('poultry_type', $type))
                ->orderByDesc('rate_date')
                ->orderBy('rate')
                ->limit(1000)
                ->get(),
        );
    }

    public function store(DailyRateRequest $request, RateService $rates): JsonResponse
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
        );

        return (new RateResource($rate))->response()->setStatusCode(201);
    }

    /** POST /rates/{rate}/select  {selected: true|false} */
    public function select(Request $request, DailyRate $rate, RateService $rates): RateResource
    {
        return new RateResource($rates->select($rate, $request->boolean('selected', true))->load('vendor'));
    }

    public function destroy(DailyRate $rate): JsonResponse
    {
        $rate->delete();

        return response()->json(null, 204);
    }

    /** rate_date by default; settlement_date with ?by=settlement. */
    private function dateColumn(Request $request): string
    {
        return $request->query('by') === 'settlement' ? 'settlement_date' : 'rate_date';
    }
}
