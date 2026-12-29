{{-- The vendor report as a PDF (mPDF). The same report on the screen is components/reports/vendor-history.tsx. --}}
@php
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $date = fn ($value) => \Illuminate\Support\Carbon::parse($value)->format('d-m-Y');
    $totals = $report['totals'];
@endphp
@include('pdf.footer', ['name' => 'foot', 'date' => $filters['from'] === $filters['to'] ? $date($filters['from']) : $date($filters['from']).' '.__('to').' '.$date($filters['to'])])
@include('pdf.heading', ['title' => $filters['vendor'] ? __('Vendor report') : __('All vendors')])

<div class="b">{{ __('History of every pickup') }}</div>
<div class="small">{{ $date($filters['from']) }} {{ __('to') }} {{ $date($filters['to']) }}@if ($filterText !== '') · {{ $filterText }}@endif</div>

@if ($report['vendors'] === [])
    <div style="margin-top: 12mm; text-align: center;">{{ __('Nothing found for these filters.') }}</div>
@elseif (count($report['vendors']) > 1)
    <table class="grid" style="margin-top: 4mm;">
        <tr><th align="center">{{ __('Vendors') }}</th><th align="center">{{ __('Pickups') }}</th><th align="center">{{ __('Amount') }}</th><th align="center">{{ __('Payment') }}</th><th align="center">{{ __('Payable to vendors') }}</th>@if ($totals['advance'] > 0)<th align="center">{{ __('Paid in advance') }}</th>@endif</tr>
        <tr class="total"><td align="center">{{ $totals['vendors'] }}</td><td align="center">{{ $totals['pickups'] }}</td><td align="center">{{ $money($totals['amount']) }}</td><td align="center">{{ $money($totals['paid']) }}</td><td align="center">{{ $money($totals['owed']) }}</td>@if ($totals['advance'] > 0)<td align="center">{{ $money($totals['advance']) }}</td>@endif</tr>
    </table>
@endif
