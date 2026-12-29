@php
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $dash = fn ($value) => (float) $value === 0.0 ? '-' : $money($value);
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
@endphp
{{-- The name is part of the head, so it is said again on every page the table goes on to. --}}
<table class="grid vendor">
    <thead><tr>
        <th class="band" colspan="7" align="{{ $start }}">{{ $vendor['kind'] === 'broker' ? __('Broker') : __('Vendor') }}: {{ $vendor['name'] }}</th>
    </tr><tr>
        <th width="15%" align="{{ $start }}">{{ __('Date') }}</th>
        <th width="13%" align="{{ $start }}">{{ __('Type') }}</th>
        <th width="13%" align="{{ $end }}">{{ __('Purchase rate') }}</th>
        <th width="14%" align="{{ $end }}">{{ __('Weight') }}</th>
        <th width="15%" align="{{ $end }}">{{ __('Amount') }}</th>
        <th width="15%" align="{{ $end }}">{{ __('Payment') }}</th>
        <th width="15%" align="{{ $end }}">{{ __('Balance') }}</th>
    </tr></thead>
    <tbody>
        @if ((float) $vendor['opening'] !== 0.0)
            <tr><td colspan="6" align="{{ $start }}">{{ __('Balance before') }}</td><td align="{{ $end }}">@include('pdf.vendor-report-balance', ['value' => $vendor['opening']])</td></tr>
        @endif
        @foreach ($vendor['rows'] as $row)
            <tr>
                <td align="{{ $start }}">{{ \Illuminate\Support\Carbon::parse($row['date'])->format('d-m-Y') }}</td>
                <td align="{{ $start }}">{{ $row['type'] ? __(\App\Enums\PoultryType::from($row['type'])->label()) : '-' }}@if ($row['stocking'])<br><span class="small">{{ __('Bulk purchase') }}</span>@endif @if ($row['guarantee'])<br><span class="small">{{ __('On guarantee') }}</span>@endif</td>
                <td align="{{ $end }}">{{ $dash($row['rate']) }}</td>
                <td align="{{ $end }}">{{ $row['weight'] ?? '-' }} @if ($row['guarantee'])<br><span class="small">{{ $row['guarantee'] }}</span>@endif</td>
                <td align="{{ $end }}">{{ $dash($row['amount']) }}</td>
                <td align="{{ $end }}">{{ $dash($row['payment']) }}@if ($row['methods'])<br><span class="small">{{ implode(', ', array_map(fn ($m) => __($m), $row['methods'])) }}</span>@endif</td>
                <td align="{{ $end }}">@include('pdf.vendor-report-balance', ['value' => $row['balance']])</td>
            </tr>
        @endforeach
        @if ($vendor['rows'] === [])
            <tr><td colspan="7" align="center">{{ __('No pickup or payment in these days.') }}</td></tr>
        @endif
        <tr class="total">
            <td colspan="3" align="{{ $start }}">{{ __('Total') }}</td>
            <td align="{{ $end }}">{!! implode('<br>', array_map(e(...), $vendor['weights'])) ?: '-' !!}</td>
            <td align="{{ $end }}">{{ $dash($vendor['amount']) }}</td>
            <td align="{{ $end }}">{{ $dash($vendor['paid']) }}</td>
            <td align="{{ $end }}">@include('pdf.vendor-report-balance', ['value' => $vendor['closing']])</td>
        </tr>
    </tbody>
</table>
@if ($vendor['open_guarantees'] > 0)
    <div class="small">{{ __('Pickups on guarantee not finished yet, so not counted here: :count', ['count' => $vendor['open_guarantees']]) }}</div>
@endif
