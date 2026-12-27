@php
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $dash = fn ($value) => (float) $value === 0.0 ? '-' : $money($value);
@endphp
<div class="name">{{ $vendor['kind'] === 'broker' ? __('Broker') : __('Vendor') }}: {{ $vendor['name'] }}</div>
<table class="grid">
    <thead><tr>
        <th width="15%">{{ __('Date') }}</th>
        <th width="13%">{{ __('Type') }}</th>
        <th width="13%">{{ __('Purchase rate') }}</th>
        <th width="14%">{{ __('Weight') }}</th>
        <th width="15%">{{ __('Amount') }}</th>
        <th width="15%">{{ __('Payment') }}</th>
        <th width="15%">{{ __('Balance') }}</th>
    </tr></thead>
    <tbody>
        @if ((float) $vendor['opening'] !== 0.0)
            <tr><td colspan="6">{{ __('Balance before') }}</td><td>@include('pdf.vendor-report-balance', ['value' => $vendor['opening']])</td></tr>
        @endif
        @foreach ($vendor['rows'] as $row)
            <tr>
                <td>{{ \Illuminate\Support\Carbon::parse($row['date'])->format('d-m-Y') }}</td>
                <td>{{ $row['type'] ? __(\App\Enums\PoultryType::from($row['type'])->label()) : '-' }}@if ($row['stocking'])<br><span class="small">{{ __('Bulk purchase') }}</span>@endif</td>
                <td>{{ $dash($row['rate']) }}</td>
                <td>{{ $row['weight'] ?? '-' }}</td>
                <td>{{ $dash($row['amount']) }}</td>
                <td>{{ $dash($row['payment']) }}@if ($row['methods'])<br><span class="small">{{ implode(', ', array_map(fn ($m) => __($m), $row['methods'])) }}</span>@endif</td>
                <td>@include('pdf.vendor-report-balance', ['value' => $row['balance']])</td>
            </tr>
        @endforeach
        @if ($vendor['rows'] === [])
            <tr><td colspan="7">{{ __('No pickup or payment in these days.') }}</td></tr>
        @endif
        <tr class="b">
            <td colspan="3">{{ __('Total') }}</td>
            <td>{!! implode('<br>', array_map(e(...), $vendor['weights'])) ?: '-' !!}</td>
            <td>{{ $dash($vendor['amount']) }}</td>
            <td>{{ $dash($vendor['paid']) }}</td>
            <td>@include('pdf.vendor-report-balance', ['value' => $vendor['closing']])</td>
        </tr>
    </tbody>
</table>
@if ($vendor['open_guarantees'] > 0)
    <div class="small">{{ __('Pickups on guarantee not finished yet, so not counted here: :count', ['count' => $vendor['open_guarantees']]) }}</div>
@endif
