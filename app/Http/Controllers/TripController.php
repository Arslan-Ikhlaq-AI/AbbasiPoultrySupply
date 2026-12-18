<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Http\Controllers\Concerns\PaginatesLists;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Resources\TripResource;
use App\Models\Trip;
use App\Services\StockService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Every trip of every day in one list: running (still on the driver's app) or
 * ended. Giving out the work of one day is on the Trips & drivers page
 * (AssignmentController).
 */
class TripController extends Controller
{
    use PaginatesLists;
    use WorksWithDates;

    private const PER_PAGE = 25;

    public function index(Request $request, StockService $stock): Response
    {
        $filters = $this->filters($request);

        $base = Trip::query()
            ->when($filters['from'] !== '', fn (Builder $q) => $q->where('trip_date', '>=', $filters['from']))
            ->when($filters['to'] !== '', fn (Builder $q) => $q->where('trip_date', '<=', $filters['to']))
            ->when($filters['q'] !== '', fn (Builder $q) => $q->where(fn (Builder $any) => $any
                ->whereHas('driver', fn (Builder $d) => $d->where('name', 'like', "%{$filters['q']}%"))
                ->orWhereHas('vehicle', fn (Builder $v) => $v
                    ->where('plate_number', 'like', "%{$filters['q']}%")
                    ->orWhere('name', 'like', "%{$filters['q']}%"))));

        $page = $base->clone()
            ->with('driver', 'vehicle')
            ->withCount([
                'orders' => fn (Builder $q) => $q->where('status', '!=', OrderStatus::Cancelled),
                'orders as orders_open' => fn (Builder $q) => $q->whereIn('status', OrderStatus::open()),
                'pickups' => fn (Builder $q) => $q->where('status', '!=', PickupStatus::Cancelled),
                'pickups as pickups_open' => fn (Builder $q) => $q->where('status', PickupStatus::Pending),
            ])
            ->withSum('orders', 'total_amount')
            ->withSum('orders', 'paid_amount')
            ->when($filters['status'] === 'running', fn (Builder $q) => $q->whereNull('ended_at'))
            ->when($filters['status'] === 'ended', fn (Builder $q) => $q->whereNotNull('ended_at'))
            ->orderByDesc('trip_date')
            ->orderBy('vehicle_id')
            ->orderBy('shift')
            ->paginate(self::PER_PAGE)
            ->withQueryString();

        $left = $stock->unsettledTripStock(tripIds: collect($page->items())->pluck('id')->all())->groupBy('trip_id');

        return Inertia::render('trips/index', [
            'filters' => $filters,
            'today' => today()->toDateString(),
            'counts' => [
                'all' => $base->clone()->count(),
                'running' => $base->clone()->whereNull('ended_at')->count(),
                'ended' => $base->clone()->whereNotNull('ended_at')->count(),
            ],
            'trips' => [
                'data' => collect($page->items())->map(fn (Trip $trip) => [
                    ...(new TripResource($trip))->resolve($request),
                    'orders_open' => (int) $trip->getAttribute('orders_open'),
                    'pickups_open' => (int) $trip->getAttribute('pickups_open'),
                    'sales' => round((float) $trip->getAttribute('orders_sum_total_amount'), 2),
                    'received' => round((float) $trip->getAttribute('orders_sum_paid_amount'), 2),
                    // Still on the vehicle, per type.
                    'left' => ($left[$trip->id] ?? collect())->values(),
                    // Who has the vehicle next that day: ending the trip leaves what is left for them.
                    'next_driver' => $trip->shift < $trip->shiftCount() ? $trip->nextShift()?->driver->name : null,
                ])->values(),
                ...$this->pageMeta($page),
            ],
        ]);
    }

    /**
     * Empty dates = every day.
     *
     * @return array{status: string, q: string, from: string, to: string}
     */
    private function filters(Request $request): array
    {
        $status = (string) $request->query('status', 'all');
        $from = $this->dateFrom($request, 'from', '');
        $to = $this->dateFrom($request, 'to', '');

        return [
            'status' => in_array($status, ['all', 'running', 'ended'], true) ? $status : 'all',
            'q' => Str::limit(trim((string) $request->query('q', '')), 80, ''),
            'from' => $from,
            'to' => $from !== '' && $to !== '' && $to < $from ? $from : $to,
        ];
    }
}
