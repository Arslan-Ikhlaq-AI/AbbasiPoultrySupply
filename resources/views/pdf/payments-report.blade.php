{{-- The payments report as a PDF (mPDF). The same report on the screen is pages/reports/payments.tsx. --}}
@php
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';

    // Left: a line per customer. [name, amount, bold]
    $left = array_map(fn ($c) => [$c['name'], $money($c['amount']), false], $report['customers']);
    if ($left === []) {
        $left[] = [__('No money received on this day'), '', false];
    }
    $left[] = [__('Total'), $money($report['received']), true];

    // Right: the sum. [label, amount, bold (a result, with a line above), small text]
    $right = [
        [$date === today()->toDateString() ? __('Today total cash') : __('Total received'), $report['received'], false, ''],
        [__('Previous cash'), $report['previous'], false, ''],
        [__('Total cash'), $report['total'], true, ''],
        [__('Expenses'), $report['expenses_total'], false, implode(', ', array_map(fn ($e) => $e['name'].' '.$money($e['amount']), $report['expenses']))],
        [__('Remaining'), $report['after_expenses'], true, ''],
        ...array_map(fn ($v) => [__('Payment :name', ['name' => $v['name']]), $v['amount'], false, ''], $report['vendors']),
        ...($report['vendors'] === [] ? [[__('No vendor was paid on this day'), 0, false, '']] : []),
        ...($report['adjusted'] != 0 ? [[__('Changed by hand'), $report['adjusted'], false, '']] : []),
        [__('Remaining'), $report['remaining'], true, ''],
    ];
    // Both sides share the rows of one table, so a long list goes on to the next page.
    $rows = max(count($left), count($right));
@endphp
<style>
    body { color: #14245c; font-size: 11pt; }
    table { border-collapse: collapse; }
    .title { text-align: center; font-size: 20pt; font-weight: bold; }
    .date { text-align: center; font-size: 11pt; }
    .rule { width: 60mm; margin: 1.5mm auto 2.5mm; border-top: 0.5mm solid #14245c; }
    .sheet { width: 100%; margin-top: 6mm; }
    .sheet td, .sheet th { padding: 2.6mm 2mm; vertical-align: middle; }
    .sheet .box { border: 0.25mm solid #14245c; text-align: center; }
    .sheet th.box { background-color: #eef1f8; }
    .b { font-weight: bold; }
    .sheet .line { border-top: 0.3mm solid #14245c; }
    .sheet .last { border-bottom: 0.3mm solid #14245c; }
    .small { font-size: 8pt; font-weight: normal; color: #55628c; }
</style>
<htmlpagefooter name="foot">
    <table width="100%" style="font-size: 8pt; color: #6b7698;"><tr>
        <td align="{{ $start }}">Abbasi Poultry Supply</td>
        <td align="{{ $end }}">{PAGENO} / {nbpg}</td>
    </tr></table>
</htmlpagefooter>
<sethtmlpagefooter name="foot" value="on" />

<div class="title">{{ __('Payments') }}</div>
<div class="rule"></div>
<div class="date">{{ __('Date') }}: {{ \Illuminate\Support\Carbon::parse($date)->format('d-m-Y') }}</div>

<table class="sheet">
    <thead><tr>
        <th class="box" width="28%">{{ __('Customer') }}</th>
        <th class="box" width="18%">{{ __('Received') }}</th>
        <th width="5%"></th>
        <th width="30%"></th>
        <th width="19%"></th>
    </tr></thead>
    <tbody>
        @for ($i = 0; $i < $rows; $i++)
            @php
                $l = $left[$i] ?? null;
                $r = $right[$i] ?? null;
                $rule = $r === null ? '' : ($r[2] ? 'b line' : '').($i === count($right) - 1 ? ' last' : '');
            @endphp
            <tr>
                <td class="{{ $l ? 'box' : '' }} {{ $l && $l[2] ? 'b' : '' }}">{{ $l[0] ?? '' }}</td>
                <td class="{{ $l ? 'box' : '' }} {{ $l && $l[2] ? 'b' : '' }}">{{ $l[1] ?? '' }}</td>
                <td></td>
                <td class="{{ $rule }}" align="{{ $start }}">{{ $r[0] ?? '' }}@if ($r && $r[3] !== '')<br><span class="small">{{ $r[3] }}</span>@endif</td>
                <td class="{{ $rule }}" align="{{ $end }}">@if ($r)<span dir="ltr">{{ $money($r[1]) }}</span>@endif</td>
            </tr>
        @endfor
    </tbody>
</table>
