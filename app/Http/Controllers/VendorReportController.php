<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Middleware\SetLocale;
use App\Models\Purchase;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\VendorHistoryService;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Mpdf\HTMLParserMode;
use Mpdf\Mpdf;
use Mpdf\Output\Destination;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The vendor report: every pickup, payment and balance, vendor by vendor,
 * on the screen, as a PDF and as an Excel file.
 *
 * @phpstan-import-type Filters from VendorHistoryService
 */
class VendorReportController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, VendorHistoryService $history): Response
    {
        $filters = $this->filters($request);
        $today = today()->toDateString();

        return Inertia::render('reports/vendors', [
            'filters' => [
                ...$filters,
                'type' => $filters['type']?->value,
                'purchase_kind' => $filters['purchase_kind']?->value,
                'method' => $filters['method']?->value,
            ],
            'today' => $today,
            // The first day with anything on it, for the "All days" button.
            'firstDay' => substr((string) (collect([Purchase::query()->min('purchase_date'), VendorPayment::query()->min('paid_on')])->filter()->min() ?? $today), 0, 10),
            'vendorOptions' => Vendor::query()->orderBy('name')->get(['id', 'name'])->map(fn (Vendor $v) => ['value' => (string) $v->id, 'label' => $v->name]),
            'methods' => collect(PaymentMethod::cases())->map(fn (PaymentMethod $m) => ['value' => $m->value, 'label' => $m->label()]),
            'report' => $history->report($filters),
        ]);
    }

    public function pdf(Request $request, VendorHistoryService $history): HttpResponse
    {
        $filters = $this->filters($request);
        $report = $history->report($filters);

        File::ensureDirectoryExists($temp = storage_path('framework/cache/mpdf'));

        $pdf = new Mpdf([
            'mode' => 'utf-8',
            'format' => 'A4',
            'margin_left' => 12, 'margin_right' => 12, 'margin_top' => 13, 'margin_bottom' => 16, 'margin_footer' => 7,
            'default_font' => app()->getLocale() === 'ur' ? 'xbriyaz' : 'freesans',
            // Names written in Urdu get a font that has the letters.
            'autoScriptToLang' => true,
            'autoLangToFont' => true,
            'tempDir' => $temp,
        ]);
        $pdf->showWatermarkText = true; // the date, see pdf/footer.blade.php
        $pdf->SetDirectionality(SetLocale::direction());
        $pdf->SetTitle(__('Vendor report'));

        // In parts: mPDF refuses one very long piece of HTML.
        $pdf->WriteHTML(view('pdf.vendor-report-css')->render(), HTMLParserMode::HEADER_CSS);
        $pdf->WriteHTML(view('pdf.vendor-report-head', ['filters' => $filters, 'filterText' => $this->filterText($filters), 'report' => $report])->render(), HTMLParserMode::HTML_BODY);

        foreach ($report['vendors'] as $vendor) {
            $pdf->WriteHTML(view('pdf.vendor-report-vendor', ['vendor' => $vendor])->render(), HTMLParserMode::HTML_BODY);
        }

        $name = $this->fileName($filters, 'pdf');

        return response($pdf->Output($name, Destination::STRING_RETURN), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$name.'"',
        ]);
    }

    /** Download the report as a CSV file (opens in Excel). */
    public function export(Request $request, VendorHistoryService $history): StreamedResponse
    {
        $filters = $this->filters($request);
        $rows = $this->rows($history->report($filters), $filters);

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
        }, $this->fileName($filters, 'csv'), ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * Dates default to the first of this month up to today; everything else to "all".
     *
     * @return Filters
     */
    private function filters(Request $request): array
    {
        $text = fn (string $key): string => is_string($value = $request->query($key)) ? $value : '';
        $oneOf = fn (string $key, array $values): ?string => in_array($text($key), $values, true) ? $text($key) : null;

        $today = today()->toDateString();
        $to = min($today, $this->dateFrom($request, 'to', $today));
        $from = min($to, $this->dateFrom($request, 'from', today()->startOfMonth()->toDateString()));

        return [
            'from' => $from,
            'to' => $to,
            'vendor' => ctype_digit($text('vendor')) ? (int) $text('vendor') : null,
            'vendor_kind' => $oneOf('vendor_kind', ['vendor', 'broker']),
            'type' => PoultryType::tryFrom($text('type')),
            'purchase_kind' => PurchaseKind::tryFrom($text('purchase_kind')),
            'show' => $oneOf('show', ['pickups', 'payments']) ?? 'all',
            'method' => PaymentMethod::tryFrom($text('method')),
            'balance' => $oneOf('balance', ['owed', 'clear', 'advance']) ?? 'all',
        ];
    }

    /**
     * The chosen filters in words, for the top of the PDF and the Excel file.
     *
     * @param  Filters  $filters
     */
    private function filterText(array $filters): string
    {
        return implode(' · ', array_map(fn (string $text) => __($text), array_filter([
            match ($filters['vendor_kind']) {
                'vendor' => 'Vendors only', 'broker' => 'Brokers only', default => null
            },
            $filters['type']?->label(),
            match ($filters['purchase_kind']) {
                PurchaseKind::Daily => 'Daily pickups', PurchaseKind::Stocking => 'Bulk purchases', default => null
            },
            match ($filters['show']) {
                'pickups' => 'Only pickups', 'payments' => 'Only payments', default => null
            },
            $filters['method']?->label(),
            match ($filters['balance']) {
                'owed' => 'Payable', 'clear' => 'Nothing payable', 'advance' => 'Paid in advance', default => null
            },
        ])));
    }

    /** @param  Filters  $filters */
    private function fileName(array $filters, string $extension): string
    {
        $vendor = $filters['vendor'] ? Vendor::query()->find($filters['vendor']) : null;
        $who = $vendor ? (Str::slug($vendor->name) ?: $vendor->id) : 'all';

        return "vendor-report-{$who}-{$filters['from']}-to-{$filters['to']}.{$extension}";
    }

    /**
     * One flat table with the vendor on every line, so Excel can sort and filter it.
     *
     * @param  array<string, mixed>  $report
     * @param  Filters  $filters
     * @return list<list<mixed>>
     */
    private function rows(array $report, array $filters): array
    {
        $rows = [
            ['Vendor report'],
            ['Dates', "{$filters['from']} to {$filters['to']}"],
            ['Filters', $this->filterText($filters) ?: 'None'],
            [],
            ['Vendor', 'Date', 'Type', 'Purchase rate', 'Weight', 'Unit', 'Amount', 'Payment', 'Paid by', 'Balance', 'Guarantee'],
        ];

        foreach ($report['vendors'] as $v) {
            $rows[] = [$v['name'], $filters['from'], 'Balance before', '', '', '', '', '', '', $v['opening']];

            foreach ($v['rows'] as $r) {
                $rows[] = [
                    $v['name'], $r['date'], $r['type'] ? PoultryType::from($r['type'])->label() : '', $r['rate'], $r['quantity'], $r['unit'],
                    $r['amount'], $r['payment'], implode(', ', $r['methods']), $r['balance'], $r['guarantee'],
                ];
            }

            $rows[] = [$v['name'], $filters['to'], 'TOTAL', '', implode(' + ', $v['weights']), '', $v['amount'], $v['paid'], '', $v['closing']];
        }

        $t = $report['totals'];
        $rows[] = [];
        $rows[] = ['ALL VENDORS', '', '', '', '', '', $t['amount'], $t['paid'], '', round($t['owed'] - $t['advance'], 2)];

        return $rows;
    }
}
