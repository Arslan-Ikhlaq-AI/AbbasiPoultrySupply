<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Services\OverallReportService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The overall summary: everything that happened in the business between two dates.
 */
class SummaryReportController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, OverallReportService $reports): Response
    {
        [$from, $to] = $this->range($request);

        return Inertia::render('reports/summary', [
            'from' => $from,
            'to' => $to,
            'today' => today()->toDateString(),
            'report' => $reports->report($from, $to),
        ]);
    }

    /**
     * Download the summary as a CSV file (opens in Excel).
     */
    public function export(Request $request, OverallReportService $reports): StreamedResponse
    {
        [$from, $to] = $this->range($request);
        $rows = $this->rows($reports->report($from, $to));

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
        }, "summary-{$from}-to-{$to}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * From the first of this month to today, unless other dates are given.
     *
     * @return array{0: string, 1: string}
     */
    private function range(Request $request): array
    {
        $from = $this->dateFrom($request, 'from', today()->startOfMonth()->toDateString());
        $to = max($from, $this->dateFrom($request, 'to', today()->toDateString()));

        return [$from, $to];
    }

    /**
     * @param  array<string, mixed>  $r
     * @return list<array<int, mixed>>
     */
    private function rows(array $r): array
    {
        $o = $r['orders']['totals'];
        $result = $r['result'];
        $cash = $r['cash'];
        $now = $r['now'];

        $rows = [
            ['Overall summary'],
            ['Dates', $r['from'].' to '.$r['to'], $r['days'].' days'],
            [],
            ['PROFIT (estimate)'],
            ['Sales (delivered)', $result['sales']],
            ['Cost of what was sold', $result['cost_of_sales']],
            ['Gross profit', $result['gross_profit']],
            ['Expenses', $result['expenses']],
            ['Driver payments', $result['driver_payments']],
            ['Net profit', $result['net_profit']],
            [],
            ['ORDERS'],
            ['All orders', $o['orders']],
            ['Delivered', $o['delivered']],
            ['Still open', $o['open']],
            ['Failed', $o['failed']],
            ['Cancelled', $o['cancelled']],
            ['Customers delivered to', $o['customers']],
            ['Delivered amount', $o['amount']],
            ['Paid on these orders', $o['paid']],
            ['Still receivable on these orders', $o['owed']],
            [],
            ['BY TYPE'],
            ['Type', 'Unit', 'Bought qty', 'Bought amount', 'Buy rate', 'Sold qty', 'Sold amount', 'Sell rate', 'Lost qty', 'Profit'],
        ];

        foreach ($r['types'] as $type) {
            $kind = PoultryType::from($type['poultry_type']);
            $rows[] = [
                $kind->label(), $kind->tradeUnit()->short(), $kind->toTrade($type['bought_quantity']), $type['bought_amount'], $kind->rateToTrade($type['buy_rate']),
                $kind->toTrade($type['sold_quantity']), $type['sold_amount'], $kind->rateToTrade($type['sell_rate']), $kind->toTrade($type['lost_quantity']), $type['profit'],
            ];
        }

        $rows[] = [];
        $rows[] = ['VENDOR PURCHASES', $r['purchases']['totals']['purchases'].' purchases', $r['purchases']['totals']['amount']];
        foreach ($r['purchases']['kinds'] as $kind) {
            $rows[] = [$kind['label'], $kind['purchases'], $kind['amount']];
        }
        $rows[] = ['Paid to vendors', $r['vendor_payments']['totals']['payments'].' payments', $r['vendor_payments']['totals']['amount']];
        $rows[] = ['Vendor', 'Purchases', 'Bought', 'Paid', 'Payable now'];
        foreach ($r['vendors']['rows'] as $v) {
            $rows[] = [$v['name'], $v['purchases'], $v['bought'], $v['paid'], $v['owed_now']];
        }

        $rows[] = [];
        $rows[] = ['CUSTOMERS', $r['customers']['new'].' new customers'];
        $rows[] = ['Customer', 'Area', 'Delivered orders', 'Billed', 'Received', 'Receivable now'];
        foreach ($r['customers']['rows'] as $c) {
            $rows[] = [$c['name'], $c['area'], $c['orders'], $c['billed'], $c['received'], $c['owed_now']];
        }

        $rows[] = [];
        $rows[] = ['MONEY RECEIVED FROM CUSTOMERS', $r['collections']['totals']['amount']];
        $rows[] = ['At delivery (drivers)', $r['collections']['totals']['at_delivery']];
        $rows[] = ['Later (cashier)', $r['collections']['totals']['later']];

        $rows[] = [];
        $rows[] = ['EXPENSES', $r['expenses']['totals']['count'].' expenses'];
        $rows[] = ['Date', 'Name', 'Reason', 'Amount', 'Paid', 'Remaining'];
        foreach ($r['expenses']['rows'] as $e) {
            $rows[] = [substr((string) $e['date'], 0, 10), $e['name'], $e['reason'], $e['amount'], $e['paid'], $e['remaining']];
        }
        $rows[] = ['TOTAL', '', '', $r['expenses']['totals']['amount'], $r['expenses']['totals']['paid'], $r['expenses']['totals']['remaining']];

        $rows[] = [];
        $rows[] = ['DRIVERS'];
        $rows[] = ['Driver', 'Trips', 'Deliveries', 'Delivered amount', 'Cash taken at delivery', 'Pay', 'Paid to driver', 'Pay remaining'];
        foreach ($r['drivers']['rows'] as $d) {
            $rows[] = [$d['name'], $d['trips'], $d['deliveries'], $d['delivered_amount'], $d['collected'], $d['pay'], $d['paid'], $d['pay_remaining']];
        }
        $rows[] = ['Driver payments', 'Date', 'Driver', 'Name', 'Amount', 'Paid', 'Remaining'];
        foreach ($r['driver_payments']['rows'] as $e) {
            $rows[] = ['', substr((string) $e['date'], 0, 10), $e['driver'], $e['name'], $e['amount'], $e['paid'], $e['remaining']];
        }

        $rows[] = [];
        $rows[] = ['CASH'];
        $rows[] = ['Money in (customers)', $cash['in']];
        $rows[] = ['Paid to vendors', $cash['out_vendors']];
        $rows[] = ['Expenses paid', $cash['out_expenses']];
        $rows[] = ['Paid to drivers', $cash['out_drivers']];
        $rows[] = ['Money out', $cash['out']];
        $rows[] = ['Net', $cash['net']];

        $balance = $r['balance'];
        $rows[] = [];
        $rows[] = ['PREVIOUS CASH AND TOTAL CASH'];
        $rows[] = ['Previous cash (before '.$r['from'].')', $balance['previous']];
        $rows[] = ['Cash of these days (received less paid to vendors, expenses and salaries)', $balance['today']];
        if ($balance['adjusted'] != 0) {
            $rows[] = ['Changed by hand', $balance['adjusted']];
        }
        $rows[] = ['Total cash at the end of '.$r['to'], $balance['total']];

        $rows[] = [];
        $rows[] = ['CASH AND BANK'];
        $rows[] = ['Account', 'Before', 'Received', 'Paid out', 'Moved in', 'Moved out', 'Corrected', 'Balance'];
        foreach ([...$r['accounts']['rows'], ['label' => 'TOTAL', ...$r['accounts']['totals']]] as $a) {
            $rows[] = [$a['label'], $a['before'], $a['received'], $a['paid'], $a['moved_in'], $a['moved_out'], $a['corrected'], $a['balance']];
        }
        foreach ($r['accounts']['moves'] as $m) {
            $rows[] = ["Moved from {$m['from_label']} to {$m['to_label']}", $m['amount']];
        }
        $rows[] = ['Waiting to clear (not in the bank yet)', $r['accounts']['waiting']];

        $rows[] = [];
        $rows[] = ['WHERE WE STAND TODAY'];
        $rows[] = ['Receivable from customers', $now['outstanding']];
        $rows[] = ['Payable to vendors', $now['vendor_payable']];
        $rows[] = ['Stock value', $now['stock_value']];

        $rows[] = [];
        $rows[] = [$r['periods']['by'] === 'month' ? 'BY MONTH' : 'BY DAY'];
        $rows[] = ['Period', 'Orders', 'Sales', 'Purchases', 'Expenses', 'Received', 'Paid to vendors'];
        foreach ($r['periods']['rows'] as $p) {
            $rows[] = [$p['period'], $p['orders'], $p['sales'], $p['purchases'], $p['expenses'], $p['received'], $p['paid_vendors']];
        }

        return $rows;
    }
}
