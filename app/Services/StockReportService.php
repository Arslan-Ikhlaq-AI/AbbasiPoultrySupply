<?php

namespace App\Services;

use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Enums\StockMovementType;
use App\Http\Resources\StockMovementResource;
use App\Models\Purchase;
use App\Models\StockMovement;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Warehouse stock reports, built from the stock movements.
 *
 * Every movement that changes the warehouse falls in one column:
 *   bought     bulk purchases, and pickups collected with no driver   (+)
 *   returned   unsold stock brought back by drivers                   (+)
 *   sent_out   loaded onto vehicles, or delivered from the warehouse  (-)
 *   lost       dead birds, weight loss, missing, short on arrival     (-)
 *   corrected  someone counted the warehouse and fixed the number     (+/-)
 * so for any day: opening + bought + returned - sent_out - lost + corrected = closing.
 */
class StockReportService
{
    /** The longest day-by-day table, so a wrong date cannot ask for years of rows. */
    public const MAX_DAYS = 400;

    /** Loss reasons people pick in the app, in the order they are shown. */
    private const LOSS_REASONS = ['Dead birds', 'Weight loss', 'Missing', StockService::SHORT_ON_ARRIVAL, 'Not returned by driver'];

    public function __construct(private readonly StockService $stock) {}

    /**
     * One row per day for one type, newest day first.
     *
     * @return array<string, mixed>
     */
    public function daily(PoultryType $type, string $from, string $to): array
    {
        $grouped = $this->grouped($type, $from, $to);
        $balance = $this->warehouseBefore($type, $from);
        $opening = $balance;
        $rows = [];

        for ($day = Carbon::parse($from); $day->toDateString() <= $to; $day->addDay()) {
            $date = $day->toDateString();
            $row = $this->buckets($grouped->get($date, collect()));
            $row['date'] = $date;
            $row['opening'] = round($balance, 2);
            $balance += $row['bought'] + $row['returned'] - $row['sent_out'] - $row['lost'] + $row['corrected'];
            $row['closing'] = round($balance, 2);
            $rows[] = $row;
        }

        $totals = $this->buckets($grouped->flatten(1));

        return [
            'poultry_type' => $type->value,
            'opening' => round($opening, 2),
            'closing' => round($balance, 2),
            'totals' => $totals,
            'days' => array_reverse($rows),
        ];
    }

    /**
     * Everything that changed the warehouse (or the vehicles) on one day.
     *
     * @return array<int, array<string, mixed>>
     */
    public function day(PoultryType $type, string $date): array
    {
        $movements = StockMovement::query()
            ->with('trip.driver', 'trip.vehicle', 'creator')
            ->where('poultry_type', $type)
            ->where('movement_date', '>=', $date)
            ->where('movement_date', '<', $this->nextDay($date))
            ->orderBy('id')
            ->get();

        return StockMovementResource::collection($movements)->resolve();
    }

    /**
     * The whole picture between two dates: per type how stock came in and went
     * out, what was lost and why, every correction, and where stock stands now.
     *
     * @return array<string, mixed>
     */
    public function overall(string $from, string $to): array
    {
        $balances = $this->stock->balances();

        $purchases = Purchase::query()
            ->with('vendor:id,name', 'pickup')
            ->where('purchase_date', '>=', $from)
            ->where('purchase_date', '<', $this->nextDay($to))
            ->get();

        $types = collect(PoultryType::cases())->map(function (PoultryType $type) use ($from, $to, $balances, $purchases): array {
            $grouped = $this->grouped($type, $from, $to)->flatten(1);
            $flow = $this->buckets($grouped);
            $opening = $this->warehouseBefore($type, $from);
            $closing = $opening + $flow['bought'] + $flow['returned'] - $flow['sent_out'] - $flow['lost'] + $flow['corrected'];

            $bulk = $purchases->where('poultry_type', $type)->where('kind', PurchaseKind::Stocking);
            $all = $purchases->where('poultry_type', $type);
            $boughtQty = (float) $all->sum('quantity');
            // What a lost kg / piece cost: the average buying rate of these days, else the latest.
            $rate = $boughtQty > 0 ? round((float) $all->sum('amount') / $boughtQty, 4) : $this->stock->unitCost($type);
            $lostTotal = $flow['lost'] + $flow['lost_on_vehicles'];
            // Birds that died on guarantee are the vendor's loss, not ours.
            $lostToVendors = (float) $all->sum(fn (Purchase $p) => (float) $p->pickup?->died_quantity);
            $cameIn = $flow['bought'] + $flow['drivers_collected'];
            $unitCost = $this->stock->unitCost($type);

            return [
                'poultry_type' => $type->value,
                'opening' => round($opening, 2),
                'closing' => round($closing, 2),
                ...$flow,
                'lost_total' => round($lostTotal, 2),
                'loss_rate' => $cameIn > 0 ? round($lostTotal / $cameIn * 100, 1) : null,
                'loss_value' => round(max(0, $lostTotal - $lostToVendors) * ($rate ?? 0), 2),
                'cost_rate' => $rate,
                'bulk' => [
                    'purchases' => $bulk->count(),
                    'bought' => round((float) $bulk->sum('quantity'), 2),
                    'received' => round((float) $bulk->sum(fn (Purchase $p) => $p->received()), 2),
                    'amount' => round((float) $bulk->sum('amount'), 2),
                ],
                'now' => [
                    'warehouse' => $balances[$type->value]['warehouse'],
                    'vehicle' => $balances[$type->value]['vehicle'],
                    'unit_cost' => $unitCost,
                    'value' => round(max(0, $balances[$type->value]['warehouse']) * ($unitCost ?? 0), 2),
                ],
            ];
        })->values();

        $losses = StockMovement::query()
            ->with('trip.driver', 'trip.vehicle', 'creator')
            ->where('type', StockMovementType::Loss)
            ->where('movement_date', '>=', $from)
            ->where('movement_date', '<', $this->nextDay($to))
            ->orderByDesc('movement_date')
            ->orderByDesc('id')
            ->get();

        $corrections = StockMovement::query()
            ->with('creator')
            ->where('type', StockMovementType::Adjustment)
            ->where('movement_date', '>=', $from)
            ->where('movement_date', '<', $this->nextDay($to))
            ->orderByDesc('movement_date')
            ->orderByDesc('id')
            ->get();

        return [
            'from' => $from,
            'to' => $to,
            'days' => (int) Carbon::parse($from)->diffInDays(Carbon::parse($to)) + 1,
            'types' => $types->all(),
            'value_now' => round($types->sum(fn (array $t) => $t['now']['value']), 2),
            'loss_value' => round($types->sum('loss_value'), 2),
            'reasons' => $this->lossReasons($losses),
            'losses' => StockMovementResource::collection($losses->take(300))->resolve(),
            'losses_count' => $losses->count(),
            'corrections' => StockMovementResource::collection($corrections->take(300))->resolve(),
            'corrections_count' => $corrections->count(),
            'vendors' => $this->bulkByVendor($purchases->where('kind', PurchaseKind::Stocking)),
        ];
    }

    /**
     * Which of the usual reasons a loss was saved with.
     */
    public static function reasonOf(?string $reason): string
    {
        foreach (self::LOSS_REASONS as $known) {
            if ($reason !== null && str_starts_with(mb_strtolower($reason), mb_strtolower($known))) {
                return $known;
            }
        }

        return 'Other';
    }

    /**
     * Sum of the warehouse column before a day: the opening stock of that day.
     */
    private function warehouseBefore(PoultryType $type, string $date): float
    {
        return round((float) StockMovement::query()
            ->where('poultry_type', $type)
            ->where('movement_date', '<', $date)
            ->sum('warehouse_change'), 2);
    }

    /**
     * Movements of one type between two dates, summed per day and kind.
     *
     * @return Collection<string, Collection<int, object>>
     */
    private function grouped(PoultryType $type, string $from, string $to): Collection
    {
        return StockMovement::query()
            ->selectRaw('movement_date as day, type, SUM(warehouse_change) as warehouse, SUM(vehicle_change) as vehicle, SUM(quantity) as quantity, COUNT(*) as entries')
            ->where('poultry_type', $type)
            ->where('movement_date', '>=', $from)
            ->where('movement_date', '<', $this->nextDay($to))
            ->groupBy('movement_date', 'type')
            ->toBase()
            ->get()
            // Dates can come back with a time on some databases.
            ->groupBy(fn (object $row) => substr((string) $row->day, 0, 10));
    }

    /**
     * Sort summed movements into the report's columns.
     *
     * @param  Collection<int, object>  $rows
     * @return array{bought: float, returned: float, sent_out: float, lost: float, corrected: float, drivers_collected: float, delivered: float, lost_on_vehicles: float, entries: int}
     */
    private function buckets(Collection $rows): array
    {
        // Rounded, and "+ 0.0" so an empty column is 0 rather than -0.
        $sum = fn (string $column, StockMovementType ...$kinds) => round((float) $rows
            ->whereIn('type', array_map(fn (StockMovementType $k) => $k->value, $kinds))
            ->sum($column), 2) + 0.0;

        return [
            'bought' => $sum('warehouse', StockMovementType::Stocked, StockMovementType::Collected),
            'returned' => $sum('warehouse', StockMovementType::Returned),
            'sent_out' => -$sum('warehouse', StockMovementType::Loaded, StockMovementType::Delivered, StockMovementType::VendorReturn) + 0.0,
            'lost' => -$sum('warehouse', StockMovementType::Loss) + 0.0,
            'corrected' => $sum('warehouse', StockMovementType::Adjustment),
            // With the drivers: not in the warehouse, but part of the day's picture.
            'drivers_collected' => $sum('vehicle', StockMovementType::Collected),
            'delivered' => $sum('quantity', StockMovementType::Delivered),
            'lost_on_vehicles' => -$sum('vehicle', StockMovementType::Loss) + 0.0,
            'entries' => (int) $rows->sum('entries'),
        ];
    }

    /**
     * Losses per reason and type.
     *
     * @param  Collection<int, StockMovement>  $losses
     * @return list<array<string, mixed>>
     */
    private function lossReasons(Collection $losses): array
    {
        return collect([...self::LOSS_REASONS, 'Other'])
            ->map(function (string $reason) use ($losses): array {
                $rows = $losses->filter(fn (StockMovement $m) => self::reasonOf($m->reason) === $reason);

                return [
                    'reason' => $reason,
                    'entries' => $rows->count(),
                    'types' => collect(PoultryType::cases())->mapWithKeys(fn (PoultryType $t) => [
                        $t->value => round((float) $rows->where('poultry_type', $t)->sum('quantity'), 2),
                    ])->all(),
                ];
            })
            ->filter(fn (array $row) => $row['entries'] > 0)
            ->values()
            ->all();
    }

    /**
     * Bulk purchases per vendor, biggest spend first.
     *
     * @param  Collection<int, Purchase>  $purchases
     * @return list<array<string, mixed>>
     */
    private function bulkByVendor(Collection $purchases): array
    {
        return $purchases
            ->groupBy('vendor_id')
            ->map(fn (Collection $rows) => [
                'name' => $rows->first()->vendor->name ?? '',
                'purchases' => $rows->count(),
                'amount' => round((float) $rows->sum('amount'), 2),
                'types' => $rows->groupBy(fn (Purchase $p) => $p->poultry_type->value)
                    ->map(fn (Collection $byType, string $type) => [
                        'poultry_type' => $type,
                        'bought' => round((float) $byType->sum('quantity'), 2),
                        'short' => round((float) $byType->sum(fn (Purchase $p) => $p->shortfall()), 2),
                    ])->values()->all(),
            ])
            ->sortByDesc('amount')
            ->values()
            ->all();
    }

    private function nextDay(string $date): string
    {
        return Carbon::parse($date)->addDay()->toDateString();
    }
}
