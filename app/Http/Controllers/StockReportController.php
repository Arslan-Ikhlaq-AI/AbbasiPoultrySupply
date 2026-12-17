<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Resources\TripResource;
use App\Models\Trip;
use App\Services\StockReportService;
use App\Services\StockService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The two warehouse reports: day by day (what came in and went out each day),
 * and the overall picture between two dates.
 */
class StockReportController extends Controller
{
    use WorksWithDates;

    /** How many days the day-by-day report shows when no dates are given. */
    public const DEFAULT_DAYS = 10;

    public function daily(Request $request, StockReportService $reports, StockService $stock): Response
    {
        [$from, $to] = $this->range($request, today()->subDays(self::DEFAULT_DAYS - 1)->toDateString());
        $type = PoultryType::tryFrom((string) $request->query('type')) ?? PoultryType::Broiler;
        $day = $request->query('day');
        $day = is_string($day) && $day >= $from && $day <= $to ? $this->dateFrom($request, 'day') : null;

        return Inertia::render('warehouse/daily', [
            'from' => $from,
            'to' => $to,
            'today' => today()->toDateString(),
            'type' => $type->value,
            'report' => $reports->daily($type, $from, $to),
            // The day opened for details (asked for when a row is opened).
            'day' => $day,
            'details' => $day ? $reports->day($type, $day) : [],
            ...$this->stockActions($request, $stock),
        ]);
    }

    public function dailyExport(Request $request, StockReportService $reports): StreamedResponse
    {
        [$from, $to] = $this->range($request, today()->subDays(self::DEFAULT_DAYS - 1)->toDateString());

        $rows = [['Daily warehouse stock'], ['Dates', "{$from} to {$to}"]];

        foreach (PoultryType::cases() as $type) {
            $report = $reports->daily($type, $from, $to);
            $rows[] = [];
            $rows[] = [strtoupper($type->label()).' ('.$type->tradeUnit()->short().')'];
            $rows[] = ['Date', 'Opening', 'Bought in', 'Returned', 'Sent out', 'Lost', 'Corrected', 'Closing', 'Collected by drivers', 'Delivered to customers'];

            foreach ($report['days'] as $d) {
                $rows[] = [$d['date'], ...$this->inTrade($type, [$d['opening'], $d['bought'], $d['returned'], $d['sent_out'], $d['lost'], $d['corrected'], $d['closing'], $d['drivers_collected'], $d['delivered']])];
            }

            $t = $report['totals'];
            $rows[] = ['TOTAL', ...$this->inTrade($type, [$report['opening'], $t['bought'], $t['returned'], $t['sent_out'], $t['lost'], $t['corrected'], $report['closing'], $t['drivers_collected'], $t['delivered']])];
        }

        return $this->csv("stock-daily-{$from}-to-{$to}.csv", $rows);
    }

    public function overall(Request $request, StockReportService $reports, StockService $stock): Response
    {
        [$from, $to] = $this->range($request, today()->startOfMonth()->toDateString(), limit: false);

        return Inertia::render('warehouse/report', [
            'from' => $from,
            'to' => $to,
            'today' => today()->toDateString(),
            'report' => $reports->overall($from, $to),
            ...$this->stockActions($request, $stock),
        ]);
    }

    public function overallExport(Request $request, StockReportService $reports): StreamedResponse
    {
        [$from, $to] = $this->range($request, today()->startOfMonth()->toDateString(), limit: false);
        $r = $reports->overall($from, $to);

        $rows = [
            ['Warehouse stock report'],
            ['Dates', "{$from} to {$to}", $r['days'].' days'],
            [],
            ['STOCK FLOW (warehouse)'],
            ['Type', 'Unit', 'Opening', 'Bought in', 'Returned', 'Sent out', 'Lost', 'Corrected', 'Closing'],
        ];

        foreach ($r['types'] as $t) {
            $type = PoultryType::from($t['poultry_type']);
            $rows[] = [$type->label(), $type->tradeUnit()->short(), ...$this->inTrade($type, [$t['opening'], $t['bought'], $t['returned'], $t['sent_out'], $t['lost'], $t['corrected'], $t['closing']])];
        }

        $rows[] = [];
        $rows[] = ['WITH THE DRIVERS'];
        $rows[] = ['Type', 'Unit', 'Collected from vendors', 'Delivered to customers', 'Lost on vehicles'];
        foreach ($r['types'] as $t) {
            $type = PoultryType::from($t['poultry_type']);
            $rows[] = [$type->label(), $type->tradeUnit()->short(), ...$this->inTrade($type, [$t['drivers_collected'], $t['delivered'], $t['lost_on_vehicles']])];
        }

        $rows[] = [];
        $rows[] = ['LOSSES', 'Estimated value', $r['loss_value']];
        $rows[] = ['Type', 'Unit', 'Lost in total', 'Loss rate %', 'Estimated value'];
        foreach ($r['types'] as $t) {
            $type = PoultryType::from($t['poultry_type']);
            $rows[] = [$type->label(), $type->tradeUnit()->short(), $type->toTrade($t['lost_total']), $t['loss_rate'], $t['loss_value']];
        }
        $rows[] = ['Reason', 'Entries', ...array_map(fn (PoultryType $t) => $t->label().' ('.$t->tradeUnit()->short().')', PoultryType::cases())];
        foreach ($r['reasons'] as $reason) {
            $rows[] = [$reason['reason'], $reason['entries'], ...array_map(fn (PoultryType $t) => $t->toTrade($reason['types'][$t->value] ?? 0), PoultryType::cases())];
        }
        $rows[] = ['Date', 'Type', 'Quantity', 'Unit', 'Where', 'Reason', 'By'];
        foreach ($r['losses'] as $m) {
            $type = PoultryType::from($m['poultry_type']);
            $rows[] = [substr((string) $m['date'], 0, 10), $m['poultry_type'], $type->toTrade($m['quantity']), $type->tradeUnit()->short(), $m['trip']['label'] ?? 'Warehouse', $m['reason'], $m['created_by']['name'] ?? ''];
        }

        $rows[] = [];
        $rows[] = ['CORRECTIONS (stock counted and fixed)'];
        $rows[] = ['Date', 'Type', 'Change', 'Unit', 'Reason', 'By'];
        foreach ($r['corrections'] as $m) {
            $type = PoultryType::from($m['poultry_type']);
            $rows[] = [substr((string) $m['date'], 0, 10), $m['poultry_type'], $type->toTrade($m['warehouse_change']), $type->tradeUnit()->short(), $m['reason'], $m['created_by']['name'] ?? ''];
        }

        $rows[] = [];
        $rows[] = ['BULK PURCHASES BY VENDOR'];
        $rows[] = ['Vendor', 'Purchases', 'Amount'];
        foreach ($r['vendors'] as $v) {
            $rows[] = [$v['name'], $v['purchases'], $v['amount']];
        }

        $rows[] = [];
        $rows[] = ['STOCK NOW', 'Value', $r['value_now']];
        $rows[] = ['Type', 'Unit', 'In warehouse', 'Out with drivers', 'Unit cost', 'Value'];
        foreach ($r['types'] as $t) {
            $type = PoultryType::from($t['poultry_type']);
            $rows[] = [$type->label(), $type->tradeUnit()->short(), ...$this->inTrade($type, [$t['now']['warehouse'], $t['now']['vehicle']]), $type->rateToTrade($t['now']['unit_cost']), $t['now']['value']];
        }

        return $this->csv("stock-report-{$from}-to-{$to}.csv", $rows);
    }

    /**
     * Quantities in the unit the type is dealt in (broiler in maund).
     *
     * @param  list<float|null>  $quantities
     * @return list<float|null>
     */
    private function inTrade(PoultryType $type, array $quantities): array
    {
        return array_map(fn (?float $quantity) => $type->toTrade($quantity), $quantities);
    }

    /**
     * What the "Update stock" buttons on both reports need: today's drivers
     * (a loss can happen on a vehicle) and the warehouse count per type.
     *
     * @return array<string, mixed>
     */
    private function stockActions(Request $request, StockService $stock): array
    {
        $balances = $stock->balances();

        return [
            'trips' => TripResource::collection(
                Trip::query()->with('driver', 'vehicle')->goingOn(today()->toDateString())->orderBy('trip_date')->orderBy('id')->get(),
            )->resolve($request),
            'balances' => collect($balances)->map(fn (array $b) => $b['warehouse'])->all(),
        ];
    }

    /**
     * From / to out of the query string. The day-by-day table is kept to
     * StockReportService::MAX_DAYS.
     *
     * @return array{0: string, 1: string}
     */
    private function range(Request $request, string $defaultFrom, bool $limit = true): array
    {
        $to = min(today()->toDateString(), $this->dateFrom($request, 'to', today()->toDateString()));
        $from = min($to, $this->dateFrom($request, 'from', $defaultFrom));

        if ($limit) {
            $earliest = Carbon::parse($to)->subDays(StockReportService::MAX_DAYS - 1)->toDateString();
            $from = max($from, $earliest);
        }

        return [$from, $to];
    }

    /**
     * @param  list<array<int, mixed>>  $rows
     */
    private function csv(string $name, array $rows): StreamedResponse
    {
        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');

            if ($out === false) {
                return;
            }

            fwrite($out, "\xEF\xBB\xBF"); // so Excel reads Urdu names correctly

            foreach ($rows as $row) {
                fputcsv($out, $row);
            }

            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}
