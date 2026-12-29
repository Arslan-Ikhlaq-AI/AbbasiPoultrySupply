<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Models\Customer;
use App\Models\Driver;
use App\Services\CustomerStatementService;
use App\Services\ReportService;
use App\Support\CustomerReportFilters;
use App\Support\PdfDownload;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The customer report: pick a customer, two dates and any other filter, and see
 * day by day what they got, what it came to, what was paid and what is owed.
 */
class ReportController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, ReportService $reports, CustomerStatementService $statements): Response
    {
        $customer = $this->customer($request);
        $filters = $this->filters($request);
        $columns = $this->columns($request);

        return Inertia::render('reports/index', [
            'filters' => [
                'customer' => $customer?->id,
                'from' => $filters->from,
                'to' => $filters->to,
                'type' => $filters->type?->value,
                'show' => $filters->show,
                'method' => $filters->method?->value,
                'bill' => $filters->bill,
                'driver' => $filters->driver,
                'columns' => array_keys($columns),
            ],
            'today' => today()->toDateString(),
            'customers' => Customer::query()->byRoute()->get()->map(fn (Customer $c) => [
                'id' => $c->id,
                'name' => $c->name,
                'phone_display' => $c->phoneDisplay(),
                'area' => $c->area,
                'is_active' => $c->is_active,
            ])->all(),
            'drivers' => Driver::query()->orderBy('name')->get(['id', 'name']),
            'methods' => array_map(fn (PaymentMethod $m) => ['value' => $m->value, 'label' => $m->label()], PaymentMethod::cases()),
            'columns' => array_map(fn (string $key, string $label) => [
                'key' => $key,
                'label' => $label,
                'always' => in_array($key, CustomerStatementService::ALWAYS, true),
            ], array_keys(CustomerStatementService::COLUMNS), CustomerStatementService::COLUMNS),
            'firstDay' => $customer ? $this->firstDay($customer) : null,
            'report' => $customer
                ? $reports->customerReport($customer, $filters->from, $filters->to, $filters->type, $filters)
                : null,
            'statement' => $customer ? $statements->statement($customer, $filters) : null,
        ]);
    }

    /** Download the statement as a PDF, with the chosen filters and columns. */
    public function pdf(Request $request, CustomerStatementService $statements): HttpResponse
    {
        $customer = $this->customer($request);
        abort_if($customer === null, 404);

        $filters = $this->filters($request);
        $columns = $this->columns($request);
        $day = fn (string $date) => Carbon::parse($date)->format('d-m-Y');

        return PdfDownload::make('pdf.customer-statement', [
            'customer' => $customer,
            'statement' => $statements->statement($customer, $filters),
            'columns' => $columns,
            'chosen' => $this->chosen($filters),
            'period' => $filters->from === $filters->to ? $day($filters->from) : $day($filters->from).' '.__('to').' '.$day($filters->to),
            'narrowed' => $filters->narrows(),
        ], __('Customer report'), $this->fileName($customer, $filters, 'pdf'), landscape: count($columns) > 8);
    }

    /**
     * Download the customer report as a CSV file (opens in Excel).
     */
    public function export(Request $request, ReportService $reports): StreamedResponse
    {
        $customer = $this->customer($request);
        abort_if($customer === null, 404);

        $filters = $this->filters($request);
        $report = $reports->customerReport($customer, $filters->from, $filters->to, $filters->type, $filters);
        $rows = $this->rows($report, $filters);
        $name = $this->fileName($customer, $filters, 'csv');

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

    private function customer(Request $request): ?Customer
    {
        $id = $request->query('customer');

        return is_numeric($id) ? Customer::query()->find((int) $id) : null;
    }

    /** What is chosen. Dates default to the first of this month up to today; anything unknown is left out. */
    private function filters(Request $request): CustomerReportFilters
    {
        $from = $this->dateFrom($request, 'from', today()->startOfMonth()->toDateString());
        $method = PaymentMethod::tryFrom($request->string('method')->toString());
        $show = $request->string('show')->toString();
        $bill = $request->string('bill')->toString();

        return new CustomerReportFilters(
            from: $from,
            to: max($from, $this->dateFrom($request, 'to', today()->toDateString())),
            type: PoultryType::tryFrom($request->string('type')->toString()),
            // A payment method only leaves payments to show.
            show: $method !== null ? 'payments' : (in_array($show, CustomerReportFilters::SHOW, true) ? $show : 'all'),
            method: $method,
            bill: in_array($bill, CustomerReportFilters::BILLS, true) ? $bill : null,
            driver: Driver::query()->whereKey($request->integer('driver'))->value('id'),
        );
    }

    /**
     * The columns to show (?columns=order,rate), every one when none are given.
     *
     * @return array<string, string>
     */
    private function columns(Request $request): array
    {
        if (! is_string($request->query('columns'))) {
            return CustomerStatementService::COLUMNS;
        }

        $keep = [...explode(',', $request->query('columns')), ...CustomerStatementService::ALWAYS];

        return array_filter(CustomerStatementService::COLUMNS, fn (string $key) => in_array($key, $keep, true), ARRAY_FILTER_USE_KEY);
    }

    /** The first day this customer got or paid something, for "All time". */
    private function firstDay(Customer $customer): ?string
    {
        $days = array_filter([$customer->orders()->min('delivery_date'), $customer->payments()->min('paid_on')]);

        return $days === [] ? null : substr((string) min($days), 0, 10);
    }

    /**
     * What was chosen, in words for the top of the PDF.
     *
     * @return array<string, string>
     */
    private function chosen(CustomerReportFilters $filters): array
    {
        $day = fn (string $date) => Carbon::parse($date)->format('d-m-Y');

        return array_filter([
            __('From') => $day($filters->from),
            __('To') => $day($filters->to),
            __('Type') => $filters->type ? __($filters->type->label()) : null,
            __('Show') => match (true) {
                $filters->method !== null, $filters->show === 'all' => null,
                default => __($filters->show === 'payments' ? 'Only payments' : 'Only deliveries'),
            },
            __('Paid by') => $filters->method ? __($filters->method->label()) : null,
            __('Bill') => match ($filters->bill) {
                'paid' => __('Paid'),
                'partial' => __('Partly paid'),
                'unpaid' => __('Unpaid'),
                default => null,
            },
            __('Driver') => $filters->driver ? Driver::query()->whereKey($filters->driver)->value('name') : null,
        ]);
    }

    private function fileName(Customer $customer, CustomerReportFilters $filters, string $extension): string
    {
        return sprintf(
            'customer-report-%s%s-%s-to-%s.%s',
            Str::slug($customer->name) ?: $customer->id,
            $filters->type ? '-'.$filters->type->value : '',
            $filters->from,
            $filters->to,
            $extension,
        );
    }

    /**
     * @param  array<string, mixed>  $report
     * @return list<list<mixed>>
     */
    private function rows(array $report, CustomerReportFilters $filters): array
    {
        ['from' => $from, 'to' => $to, 'type' => $type] = get_object_vars($filters);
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
            ...($filters->method ? [['Paid by', $filters->method->label()]] : []),
            ...($filters->show !== 'all' ? [['Show', 'Only '.$filters->show]] : []),
            ...($filters->bill ? [['Bill', $filters->bill]] : []),
            ...($filters->driver ? [['Driver', Driver::query()->whereKey($filters->driver)->value('name')]] : []),
            [],
            ['Orders', $totals['orders']],
            ['Delivered orders', $totals['delivered_orders']],
            ['Bought (delivered amount)', $totals['amount']],
            ['Paid on these orders', $totals['paid']],
            ['Still receivable on these orders', $totals['owed']],
            [],
            ['Account (all types)'],
            ['Receivable before '.$from, $account['brought_forward']],
            ['Delivered in these days', $account['billed']],
            ['Received in these days', $account['received']],
            ['Receivable at end of '.$to, $account['closing']],
            ['Receivable today', $account['now']],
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
            'Net rate', 'Line amount', 'Order amount', 'Paid', 'Receivable',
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

        $rows[] = ['TOTAL', '', '', $totals['received'], '', '', ''];

        return $rows;
    }
}
