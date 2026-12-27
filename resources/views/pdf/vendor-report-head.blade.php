{{-- The vendor report as a PDF (mPDF). The same report on the screen is components/reports/vendor-history.tsx. --}}
@php
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $date = fn ($value) => \Illuminate\Support\Carbon::parse($value)->format('d-m-Y');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $totals = $report['totals'];
@endphp
<htmlpagefooter name="foot">
    <table width="100%" style="font-size: 8pt; color: #6b7698;"><tr>
        <td align="{{ $rtl ? 'right' : 'left' }}">Abbasi Poultry Supply</td>
        <td align="{{ $rtl ? 'left' : 'right' }}">{PAGENO} / {nbpg}</td>
    </tr></table>
</htmlpagefooter>
<sethtmlpagefooter name="foot" value="on" />

<div class="title">{{ $filters['vendor'] ? __('Vendor report') : __('All vendors') }}</div>
<div class="rule"></div>
<div class="sub">{{ __('History of every pickup') }}</div>
<div class="sub">{{ $date($filters['from']) }} {{ __('to') }} {{ $date($filters['to']) }}</div>
@if ($filterText !== '')<div class="sub">{{ $filterText }}</div>@endif

@if ($report['vendors'] === [])
    <div class="sub" style="margin-top: 12mm;">{{ __('Nothing found for these filters.') }}</div>
@elseif (count($report['vendors']) > 1)
    <table class="grid" style="margin-top: 6mm;">
        <tr><th>{{ __('Vendors') }}</th><th>{{ __('Pickups') }}</th><th>{{ __('Amount') }}</th><th>{{ __('Payment') }}</th><th>{{ __('We owe vendors') }}</th>@if ($totals['advance'] > 0)<th>{{ __('Paid in advance') }}</th>@endif</tr>
        <tr class="b"><td>{{ $totals['vendors'] }}</td><td>{{ $totals['pickups'] }}</td><td>{{ $money($totals['amount']) }}</td><td>{{ $money($totals['paid']) }}</td><td>{{ $money($totals['owed']) }}</td>@if ($totals['advance'] > 0)<td>{{ $money($totals['advance']) }}</td>@endif</tr>
    </table>
@endif
