<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PaymentSource;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\WhatsAppMessageStatus;
use App\Http\Resources\OrderResource;
use App\Http\Resources\TripResource;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\Vehicle;
use App\Models\WhatsAppMessage;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Everything the "Today" screen shows, in one place so the web dashboard
 * and the API return the same numbers.
 */
class DashboardService
{
    public function __construct(
        private readonly StockService $stock,
        private readonly OrderService $orders,
        private readonly ReportService $reports,
        private readonly TripService $trips,
    ) {}

    /**
     * "Start the day": today's selling rate per type and the trips, today's and
     * those already made for a later delivery day.
     *
     * @return array<string, mixed>
     */
    public function setup(): array
    {
        $date = today()->toDateString();
        $hasTrips = Trip::query()->where('trip_date', $date)->exists();
        $last = $hasTrips ? null : $this->trips->lastDay($date);

        return [
            'rates' => collect(PoultryType::cases())->map(function (PoultryType $type) use ($date): array {
                // Today's rate, or the last one set before today (still in force).
                $row = SellingRate::query()
                    ->with('setter:id,name')
                    ->where('poultry_type', $type)
                    ->where('rate_date', '<=', $date)
                    ->orderByDesc('rate_date')
                    ->first();

                return [
                    'poultry_type' => $type->value,
                    'rate' => $row ? (float) $row->rate : null,
                    'date' => $row?->rate_date,
                    'set_today' => $row?->rate_date === $date,
                    'set_by' => $row?->setter?->name,
                    'set_at' => $row?->updated_at?->toIso8601String(),
                ];
            })->values(),
            'trips' => TripResource::collection($this->trips->number(
                Trip::query()->with('driver', 'vehicle')->where('trip_date', '>=', $date)->orderBy('trip_date')->orderBy('id')->get(),
            ))->resolve(),
            'drivers' => Driver::query()
                ->active()
                ->orderBy('name')
                ->addSelect(['last_vehicle_id' => Trip::query()
                    ->select('vehicle_id')
                    ->whereColumn('trips.driver_id', 'drivers.id')
                    ->orderByDesc('trip_date')
                    ->orderByDesc('id')
                    ->limit(1),
                ])
                ->get()
                ->map(fn (Driver $driver) => [
                    'id' => $driver->id,
                    'name' => $driver->name,
                    'last_vehicle_id' => $driver->getAttribute('last_vehicle_id'),
                ])
                ->values(),
            'vehicles' => Vehicle::query()->active()->orderBy('plate_number')->get(['id', 'name', 'plate_number']),
            // Offer "same drivers as last time" until someone is chosen for today.
            'repeat' => $last === null ? null : [
                'date' => $last['date'],
                'drivers' => $last['trips']->map(fn (Trip $trip) => $trip->label())->values(),
            ],
        ];
    }

    /**
     * The selling rate in force on every day of a month (newest day first), so
     * anyone can look back at what customers were charged.
     *
     * @param  string|null  $month  "2026-11"; defaults to this month
     * @return array<string, mixed>
     */
    public function rateHistory(?string $month = null): array
    {
        $today = today();
        $start = $month !== null && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) === 1
            ? Carbon::createFromFormat('!Y-m', $month)->startOfMonth()
            : $today->copy()->startOfMonth();

        if ($start->gt($today)) {
            $start = $today->copy()->startOfMonth();
        }

        $end = $start->copy()->endOfMonth()->startOfDay()->min($today);

        $rows = SellingRate::query()
            ->with('setter:id,name')
            ->whereBetween('rate_date', [$start->toDateString(), $end->toDateString()])
            ->get()
            ->groupBy('rate_date');

        // What was in force when the month started.
        $current = collect(PoultryType::cases())->mapWithKeys(fn (PoultryType $type) => [
            $type->value => SellingRate::rateFor($type, $start->copy()->subDay()->toDateString()),
        ])->all();

        $days = [];

        for ($day = $start->copy(); $day->lte($end); $day->addDay()) {
            $date = $day->toDateString();
            $setToday = $rows->get($date, collect());
            $rates = [];

            foreach (PoultryType::cases() as $type) {
                $row = $setToday->first(fn (SellingRate $r) => $r->poultry_type === $type);
                $before = $current[$type->value];

                if ($row !== null) {
                    $current[$type->value] = (float) $row->rate;
                }

                $rates[$type->value] = [
                    'rate' => $current[$type->value],
                    'set' => $row !== null,
                    'change' => $row !== null && $before !== null ? round((float) $row->rate - $before, 4) : null,
                ];
            }

            $days[] = [
                'date' => $date,
                'rates' => $rates,
                'set_by' => $setToday->map(fn (SellingRate $r) => $r->setter?->name)->filter()->unique()->values(),
            ];
        }

        $first = SellingRate::query()->min('rate_date');
        $next = $start->copy()->addMonth();

        return [
            'month' => $start->format('Y-m'),
            'prev' => $first !== null && $first < $start->toDateString() ? $start->copy()->subMonth()->format('Y-m') : null,
            'next' => $next->lte($today) ? $next->format('Y-m') : null,
            'days' => array_reverse($days),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function today(): array
    {
        $date = today()->toDateString();

        // The rates we buy at today: those that settle today.
        $rates = DailyRate::query()->with('vendor:id,name')->settlingOn($date)->orderBy('rate')->get();
        $plan = PurchasePlan::query()->with('items')->where('plan_date', $date)->first();
        $pickups = $plan ? $plan->items->where('status', '!=', PickupStatus::Cancelled) : collect();
        $orders = Order::query()->with('customer', 'items', 'trip.driver', 'trip.vehicle')->where('delivery_date', $date)->byCustomerRoute()->orderBy('id')->get();
        $live = $orders->where('status', '!=', OrderStatus::Cancelled);
        $open = $live->filter(fn (Order $o) => $o->status->isOpen());
        $trips = Trip::query()
            ->with('driver', 'vehicle')
            ->withCount([
                'pickups as to_collect' => fn ($q) => $q->where('status', '!=', PickupStatus::Cancelled),
                'pickups as collected' => fn ($q) => $q->where('status', PickupStatus::Collected),
            ])
            ->where('trip_date', $date)
            ->get();
        $standing = $this->reports->standing();
        $balances = $this->stock->balances();
        $demand = $this->orders->demand($date);
        // Birds on a trip that delivers later are not late: they are supposed to be on the vehicle.
        $later = Trip::query()->where('trip_date', '>', $date)->pluck('id');
        $unsettled = $this->stock->unsettledTripStock()->reject(fn (array $row) => $later->contains($row['trip_id']));
        $toReview = WhatsAppMessage::query()->where('status', WhatsAppMessageStatus::NeedsReview)->whereNull('resolved_at')->count();

        $collectedToday = (float) Payment::query()->where('paid_on', $date)->sum('amount');
        $delivered = $live->filter(fn (Order $o) => $o->status->isDelivered());

        return [
            'date' => $date,
            'rates' => collect(PoultryType::cases())->map(function (PoultryType $type) use ($rates, $date): array {
                $ofType = $rates->where('poultry_type', $type)->values();
                $best = $ofType->first();

                return [
                    'poultry_type' => $type->value,
                    'count' => $ofType->count(),
                    'best' => $best ? ['rate' => (float) $best->rate, 'vendor' => $best->vendor->name] : null,
                    'selling_rate' => SellingRate::rateFor($type, $date),
                ];
            })->values(),
            'plan' => [
                'status' => $plan?->status->value,
                // Every pickup still to collect is on a driver's phone.
                'sent' => $plan !== null && $plan->sent_at !== null && $this->pickupsWaiting($plan) === 0,
                // Still to collect and not on a phone: no driver or no rate yet.
                'waiting' => $plan === null ? 0 : $this->pickupsWaiting($plan),
                'pickups' => $pickups->count(),
                'collected' => $pickups->where('status', PickupStatus::Collected)->count(),
                'estimated_cost' => round($pickups->sum(fn (PurchasePlanItem $i) => $i->estimatedAmount()), 2),
                'types' => collect(PoultryType::cases())->map(fn (PoultryType $type) => [
                    'poultry_type' => $type->value,
                    'ordered' => (float) ($demand[$type->value] ?? 0),
                    'planned' => round((float) $pickups->where('poultry_type', $type)->sum('quantity'), 2),
                    'collected' => round((float) $pickups->where('poultry_type', $type)->sum('collected_quantity'), 2),
                ])->values(),
            ],
            'orders' => [
                'total' => $live->count(),
                'needs_confirmation' => $live->where('status', OrderStatus::NeedsConfirmation)->count(),
                'open' => $open->count(),
                'unassigned' => $open->whereNull('trip_id')->count(),
                // With a driver but not on the phone: they still need checking.
                'not_sent' => $open->whereNotNull('trip_id')->whereNull('sent_at')->count(),
                'delivered' => $delivered->count(),
                'failed' => $live->where('status', OrderStatus::Failed)->count(),
            ],
            // The next deliveries still to be made.
            'pending_deliveries' => OrderResource::collection($open->take(8)->values())->resolve(),
            'trips' => $trips->map(fn (Trip $trip) => [
                ...(new TripResource($trip))->resolve(),
                'orders' => $live->where('trip_id', $trip->id)->count(),
                'delivered' => $delivered->where('trip_id', $trip->id)->count(),
                'pickups' => (int) $trip->getAttribute('to_collect'),
                'collected' => (int) $trip->getAttribute('collected'),
            ])->values(),
            'money' => [
                'sales_today' => round($delivered->sum(fn (Order $o) => (float) $o->total_amount), 2),
                'purchases_today' => round((float) Purchase::query()->where('purchase_date', $date)->sum('amount'), 2),
                'collected_today' => round($collectedToday, 2),
                'collected_at_delivery' => round((float) Payment::query()->where('paid_on', $date)->where('source', PaymentSource::Delivery)->sum('amount'), 2),
                'outstanding' => $standing['outstanding'],
                'customers_owing' => $standing['customers_owing'],
                'vendor_payable' => $standing['vendor_payable'],
                'stock_value' => $standing['stock_value'],
            ],
            'stock' => collect(PoultryType::cases())->map(fn (PoultryType $type) => [
                'poultry_type' => $type->value,
                'warehouse' => $balances[$type->value]['warehouse'],
                'vehicle' => $balances[$type->value]['vehicle'],
            ])->values(),
            'steps' => $this->steps($rates->count(), $plan, $pickups->count(), $live->count(), $open, $trips->count(), $delivered->count(), $standing['customers_owing'], $unsettled->count()),
            'alerts' => $this->alerts($this->orders->demand($date, openOnly: true)->all(), $pickups, $balances, $toReview, $unsettled->count()),
        ];
    }

    /**
     * Pickups still to collect that are not on a driver's phone: they have no
     * driver or no rate yet. (With both, a pickup goes out by itself.)
     */
    private function pickupsWaiting(PurchasePlan $plan): int
    {
        return $plan->items->where('status', PickupStatus::Pending)->whereNull('sent_at')->count();
    }

    /**
     * The working day as a short checklist, so anyone can see what to do next.
     *
     * @param  Collection<int, Order>  $open
     * @return list<array{key: string, title: string, detail: string, done: bool, href: string}>
     */
    private function steps(int $rates, ?PurchasePlan $plan, int $pickups, int $orders, $open, int $trips, int $delivered, int $owing, int $unsettled): array
    {
        $unassigned = $open->whereNull('trip_id')->count();
        // With a driver, but not on the phone until a person has checked them.
        $toCheck = $open->whereNotNull('trip_id')->whereNull('sent_at')->count();
        $waiting = $plan === null ? 0 : $this->pickupsWaiting($plan);

        return [
            [
                'key' => 'rates',
                'title' => __('Get rates'),
                'detail' => $rates > 0 ? __(':rates rate(s) received today', ['rates' => $rates]) : __('No rates yet today'),
                'done' => $rates > 0,
                'href' => route('rates.index', absolute: false),
            ],
            [
                'key' => 'orders',
                'title' => __('Take orders'),
                'detail' => $orders > 0 ? __(':orders order(s) for today', ['orders' => $orders]) : __('No orders yet today'),
                'done' => $orders > 0,
                'href' => route('orders.index', absolute: false),
            ],
            [
                'key' => 'plan',
                'title' => __('Plan purchase'),
                'detail' => match (true) {
                    $pickups === 0 => __('Choose vendors and quantities'),
                    $waiting > 0 => __(':count pickup(s) need a driver or a rate', ['count' => $waiting]),
                    default => __(':pickups pickup(s) with the drivers', ['pickups' => $pickups]),
                },
                // Done when every pickup still to collect is on a driver's phone.
                'done' => $pickups > 0 && $waiting === 0,
                'href' => route('purchase-plan.index', absolute: false),
            ],
            [
                'key' => 'assign',
                'title' => __('Make trips'),
                'detail' => match (true) {
                    $trips === 0 => __('No trip made for today'),
                    $unassigned > 0 => __(':unassigned order(s) have no driver', ['unassigned' => $unassigned]),
                    $toCheck > 0 => __(':count order(s) need checking', ['count' => $toCheck]),
                    default => __(':trips driver(s) ready', ['trips' => $trips]),
                },
                // Pickups count too: every vendor has to reach a driver as well.
                'done' => $trips > 0 && $unassigned === 0 && $toCheck === 0 && $waiting === 0,
                'href' => route('assignments.index', absolute: false),
            ],
            [
                'key' => 'deliver',
                'title' => __('Deliver'),
                'detail' => $open->count() > 0 ? __(':count still to deliver, :delivered done', ['count' => $open->count(), 'delivered' => $delivered]) : ($delivered > 0 ? __('All :delivered delivered', ['delivered' => $delivered]) : __('Nothing delivered yet')),
                'done' => $orders > 0 && $open->count() === 0,
                'href' => route('orders.index', absolute: false),
            ],
            [
                'key' => 'collect',
                'title' => __('Collect payments'),
                'detail' => $owing > 0 ? __('Receivable from :owing customer(s)', ['owing' => $owing]) : __('Nothing receivable'),
                'done' => $owing === 0,
                'href' => route('payments.index', absolute: false),
            ],
            [
                'key' => 'stock',
                'title' => __('Return unsold stock'),
                'detail' => $unsettled > 0 ? __('Stock is still out with drivers') : __('Nothing left on the vehicles'),
                'done' => $unsettled === 0,
                'href' => route('warehouse.index', absolute: false),
            ],
        ];
    }

    /**
     * @param  array<string, float>  $demand  still to deliver today, per type
     * @param  Collection<int, PurchasePlanItem>  $pickups
     * @param  array<string, array{warehouse: float, vehicle: float}>  $balances
     * @return list<array{level: string, message: string, href: string}>
     */
    private function alerts(array $demand, $pickups, array $balances, int $toReview, int $unsettled): array
    {
        $alerts = [];

        if ($toReview > 0) {
            $alerts[] = [
                'level' => 'warning',
                'message' => __(':to_review WhatsApp message(s) could not be read and need checking.', ['to_review' => $toReview]),
                'href' => route('whatsapp.index', absolute: false),
            ];
        }

        foreach (PoultryType::cases() as $type) {
            // Still to deliver, against what we have in hand plus what is still to be collected.
            $toDeliver = (float) ($demand[$type->value] ?? 0);
            $available = max(0, $balances[$type->value]['warehouse'])
                + max(0, $balances[$type->value]['vehicle'])
                + (float) $pickups->where('poultry_type', $type)->where('status', PickupStatus::Pending)->sum('quantity');

            if ($toDeliver > 0 && $available < $toDeliver) {
                $alerts[] = [
                    'level' => 'critical',
                    'message' => __(':type: :quantity still to deliver, but only :quantity2 is in stock or planned.', ['type' => __($type->label()), 'quantity' => $type->format($toDeliver), 'quantity2' => $type->format($available)]),
                    'href' => route('purchase-plan.index', absolute: false),
                ];
            }

            if ($balances[$type->value]['warehouse'] < 0) {
                $alerts[] = [
                    'level' => 'critical',
                    'message' => __(':type warehouse stock is below zero. Count the stock and correct it.', ['type' => __($type->label())]),
                    'href' => route('warehouse.index', absolute: false),
                ];
            }
        }

        $overLimit = Customer::query()->withBalance()->whereNotNull('credit_limit')->get()
            ->filter(fn (Customer $c) => $c->balance() > (float) $c->credit_limit);

        $first = $overLimit->first();

        if ($first !== null) {
            $alerts[] = [
                'level' => 'warning',
                'message' => $overLimit->count() === 1
                    ? __('The receivable from :name is above their credit limit.', ['name' => $first->name])
                    : __(':count customers have a receivable above their credit limit.', ['count' => $overLimit->count()]),
                'href' => route('payments.index', absolute: false),
            ];
        }

        if ($unsettled > 0 && now()->hour >= 18) {
            $alerts[] = [
                'level' => 'warning',
                'message' => __('Some stock has not been returned by the drivers yet.'),
                'href' => route('warehouse.index', absolute: false),
            ];
        }

        return $alerts;
    }
}
