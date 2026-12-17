<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Models\Customer;
use App\Services\ReportService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The customer report: pick a customer, two dates and (optionally) a poultry
 * type, and see every order, what it came to, what was paid and what is owed.
 */
class ReportController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, ReportService $reports): Response
    {
        $filters = $this->filters($request);
        $customer = $filters['customer'];

        return Inertia::render('reports/index', [
            'filters' => [
                'customer' => $customer?->id,
                'from' => $filters['from'],
                'to' => $filters['to'],
                'type' => $filters['type']?->value,
            ],
            'today' => today()->toDateString(),
            'customers' => Customer::query()->orderBy('name')->get()->map(fn (Customer $c) => [
                'id' => $c->id,
                'name' => $c->name,
                'phone_display' => $c->phoneDisplay(),
                'area' => $c->area,
                'is_active' => $c->is_active,
            ])->all(),
            'report' => $customer
                ? $reports->customerReport($customer, $filters['from'], $filters['to'], $filters['type'])
                : null,
        ]);
    }

    /**
     * Download the customer report as a CSV file (opens in Excel).
     */
    public function export(Request $request, ReportService $reports): StreamedResponse
    {
        $filters = $this->filters($request);
        $customer = $filters['customer'];

        abort_if($customer === null, 404);

        $type = $filters['type'];
        $report = $reports->customerReport($customer, $filters['from'], $filters['to'], $type);
        $rows = $this->rows($report, $filters['from'], $filters['to'], $type);

        $name = sprintf(
            'customer-report-%s%s-%s-to-%s.csv',
            Str::slug($customer->name) ?: $customer->id,
            $type ? '-'.$type->value : '',
            $filters['from'],
            $filters['to'],
        );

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

    /**
     * The three filters. Dates default to the first of this month up to today.
     *
     * @return array{customer: Customer|null, from: string, to: string, type: PoultryType|null}
     */
    private function filters(Request $request): array
    {
        $id = $request->query('customer');
        $customer = is_numeric($id) ? Customer::query()->find((int) $id) : null;

        $from = $this->dateFrom($request, 'from', today()->startOfMonth()->toDateString());
        $to = max($from, $this->dateFrom($request, 'to', today()->toDateString()));

        $type = PoultryType::tryFrom((string) $request->query('type', ''));

        return ['customer' => $customer, 'from' => $from, 'to' => $to, 'type' => $type];
    }

    /**
     * @param  array<string, mixed>  $report
     * @return list<list<mixed>>
     */
    private function rows(array $report, string $from, string $to, ?PoultryType $type): array
    {
        $customer = $report['customer'];
        $totals = $report['totals'];
        $account = $report['account'];

        $rows = [
            ['Customer report'],
            ['Customer', $customer['name']],
            ['Phone', $customer['phone_display']],
            ['Area', $customer['area']],
            ['Dates', $from.' to '.$to],
            ['Type', $type?->label() ?? 'All types'],
            [],
            ['Orders', $totals['orders']],
            ['Delivered orders', $totals['delivered_orders']],
            ['Bought (delivered amount)', $totals['amount']],
            ['Paid on these orders', $totals['paid']],
            ['Still owed on these orders', $totals['owed']],
            [],
            ['Account (all types)'],
            ['Owed before '.$from, $account['brought_forward']],
            ['Delivered in these days', $account['billed']],
            ['Received in these days', $account['received']],
            ['Owed at end of '.$to, $account['closing']],
            ['Owed today', $account['now']],
            [],
            ['Type', 'Delivered quantity', 'Unit', 'Amount', 'Average rate', 'Orders'],
        ];

        foreach ($report['types'] as $line) {
            $kind = PoultryType::from($line['poultry_type']);
            $rows[] = [$kind->label(), $kind->toTrade($line['quantity']), $kind->tradeUnit()->short(), $line['amount'], $kind->rateToTrade($line['average_rate']), $line['orders']];
        }

        $rows[] = [];
        $rows[] = [
            'Date', 'Order', 'Status', 'Type', 'Ordered quantity', 'Delivered quantity', 'Unit', 'Rate', 'Discount',
            'Net rate', 'Line amount', 'Order amount', 'Paid', 'Owed',
        ];

        foreach ($report['rows'] as $row) {
            foreach ($row['items'] as $i => $item) {
                $kind = PoultryType::from($item['poultry_type']);

                // Order-level money is only printed on the first line of an order.
                $rows[] = [
                    substr((string) $row['delivery_date'], 0, 10), $row['number'], $row['status_label'], $kind->label(),
                    $kind->toTrade($item['ordered_quantity']), $kind->toTrade($item['delivered_quantity']), $kind->tradeUnit()->short(),
                    $kind->rateToTrade($item['rate']), $kind->rateToTrade($item['discount']), $kind->rateToTrade($item['net_rate']), $item['amount'],
                    $i === 0 ? $row['amount'] : '',
                    $i === 0 ? $row['paid'] : '',
                    $i === 0 ? $row['owed'] : '',
                ];
            }
        }

        $rows[] = ['TOTAL', '', '', '', '', '', '', '', '', '', '', $totals['amount'], $totals['paid'], $totals['owed']];

        $rows[] = [];
        $rows[] = ['Money received (all types)'];
        $rows[] = ['Date', 'Receipt', 'For order', 'Amount', 'Method', 'Taken by', 'Note'];

        foreach ($report['payments'] as $payment) {
            $rows[] = [
                substr((string) $payment['paid_on'], 0, 10), $payment['receipt'],
                $payment['order_number'] ?? 'Opening balance / advance', $payment['amount'], $payment['method'],
                $payment['source'] === 'delivery' ? 'Driver, at delivery' : ($payment['collected_by'] ?? 'Cashier'),
                $payment['note'],
            ];
        }

        $rows[] = ['TOTAL', '', '', $account['received'], '', '', ''];

        return $rows;
    }
}
