{{-- The customer report as a PDF (mPDF). The same sheet on the screen is components/reports/customer-statement.tsx. --}}
@php
    $money = fn ($value) => $value === null ? '' : rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
    $wide = count($columns) > 8;
    $before = array_search('amount', array_keys($columns), true);
    $free = ['driver', 'note', 'taken_by', 'method'];
@endphp
<style>
    body { color: #14245c; font-size: {{ $wide ? '9.5pt' : '10.5pt' }}; }
    table { border-collapse: collapse; }
    .title { text-align: center; font-size: 20pt; font-weight: bold; }
    .rule { width: 72mm; margin: 1.5mm auto 5mm; border-top: 0.5mm solid #14245c; }
    .customer { font-size: 14pt; font-weight: bold; }
    .small { font-size: 9pt; }
    .grid { width: 100%; margin-top: 4mm; }
    .grid td, .grid th { border: 0.25mm solid #14245c; text-align: center; vertical-align: middle; padding: {{ $wide ? '2mm 1mm' : '2.8mm 2mm' }}; }
    .grid th { font-weight: bold; background-color: #eef1f8; }
    .b td { font-weight: bold; }
</style>
<htmlpagefooter name="foot">
    <table width="100%" style="font-size: 8pt; color: #6b7698;"><tr>
        <td align="{{ $start }}">Abbasi Poultry Supply</td>
        <td align="{{ $end }}">{PAGENO} / {nbpg}</td>
    </tr></table>
</htmlpagefooter>
<sethtmlpagefooter name="foot" value="on" />

<div class="title">{{ __('Customer report') }}</div>
<div class="rule"></div>

<table width="100%"><tr>
    <td align="{{ $start }}" style="vertical-align: top;">
        <div class="customer">{{ __('Customer') }}: {{ $customer->name }}</div>
        <div class="small"><span dir="ltr">{{ $customer->phoneDisplay() }}</span>@if ($customer->area) · {{ $customer->area }}@endif</div>
    </td>
    <td align="{{ $end }}" class="small" style="vertical-align: top;">
        @foreach ($chosen as $label => $value)
            <b>{{ $label }}:</b> {{ $value }}@if (! $loop->last)<br>@endif
        @endforeach
    </td>
</tr></table>

<table class="grid" autosize="1">
    <thead><tr>
        @foreach ($columns as $key => $label)<th @if ($wide && in_array($key, $free, true)) style="width: {{ $key === 'method' ? 30 : 22 }}mm;" @endif>{{ __($label) }}</th>@endforeach
    </tr></thead>
    <tbody>
        @if ($statement['opening'] != 0)
            <tr>
                <td colspan="{{ $before }}">{{ __('Previous balance') }}</td>
                @foreach (array_slice(array_keys($columns), $before) as $key)
                    <td>{{ $key === 'balance' ? $money($statement['opening']) : '' }}</td>
                @endforeach
            </tr>
        @endif
        @forelse ($statement['rows'] as $row)
            <tr>
                @foreach (array_keys($columns) as $key)
                    @if ($key === 'date')
                        <td style="white-space: nowrap;">{{ \Illuminate\Support\Carbon::parse($row['date'])->format('d-m-Y') }}</td>
                    @elseif (in_array($key, ['amount', 'payment', 'balance'], true))
                        <td>{{ $money($row[$key]) }}</td>
                    @else
                        <td @if (! in_array($key, $free, true)) style="white-space: nowrap;" @endif>@foreach ($row['lines'][$key] as $line){{ $line }}@if (! $loop->last)<br>@endif @endforeach</td>
                    @endif
                @endforeach
            </tr>
        @empty
            <tr><td colspan="{{ count($columns) }}">{{ __('Nothing in these days with these filters.') }}</td></tr>
        @endforelse
        <tr class="b">
            <td colspan="{{ $before }}">{{ __('Total') }}</td>
            @foreach (array_slice(array_keys($columns), $before) as $key)
                <td>{{ ['amount' => $money($statement['amount']), 'payment' => $money($statement['payment']), 'balance' => $money($statement['closing'])][$key] ?? '' }}</td>
            @endforeach
        </tr>
    </tbody>
</table>

@if ($narrowed)
    <p class="small">{{ __('Some rows or amounts are left out by the filters. The balance is always the whole account.') }}</p>
@endif
@if ($statement['closing'] < 0)
    <p class="small">{{ __('A minus amount means the customer paid in advance.') }}</p>
@endif
