{{-- The payments of one day ($date, $report), under the heading. Used by payments-report and full-day; its style is payments-sheet-css. $band is a title above the table. --}}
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

<table class="grid">
    <thead>
    @isset($band)<tr><th class="band" colspan="5" align="{{ $start }}">{{ $band }}</th></tr>@endisset
    <tr>
        <th width="28%" align="{{ $start }}">{{ __('Customer') }}</th>
        <th width="18%" align="{{ $end }}">{{ __('Received') }}</th>
        <th class="gap" width="5%"></th>
        <th width="30%" align="{{ $start }}">{{ __('Cash') }}</th>
        <th width="19%" align="{{ $end }}">{{ __('Amount') }}</th>
    </tr>
    </thead>
    <tbody>
        @for ($i = 0; $i < $rows; $i++)
            @php
                $l = $left[$i] ?? null;
                $r = $right[$i] ?? null;
                $class = fn (?array $cell) => $cell === null ? 'gap' : ($cell[2] ? 'line' : '');
            @endphp
            <tr>
                <td class="{{ $class($l) }}" align="{{ $start }}">{{ $l[0] ?? '' }}</td>
                <td class="{{ $class($l) }}" align="{{ $end }}">{{ $l[1] ?? '' }}</td>
                <td class="gap"></td>
                <td class="{{ $class($r) }}" align="{{ $start }}">{{ $r[0] ?? '' }}@if ($r && $r[3] !== '')<br><span class="small">{{ $r[3] }}</span>@endif</td>
                <td class="{{ $class($r) }}" align="{{ $end }}">@if ($r)<span dir="ltr">{{ $money($r[1]) }}</span>@endif</td>
            </tr>
        @endfor
    </tbody>
</table>

@include('pdf.money-accounts', ['accounts' => $report['accounts'], 'total' => $report['remaining']])
