{{-- One customer on the Munshi's list: what they got, what they paid, and every older unpaid delivery. --}}
@php use App\Support\PaperText as P; @endphp
@php
    $customer = $block['customer'];
    $statuses = ['paid_to_driver' => 'Paid to driver', 'closed' => 'Paid in full', 'partial' => 'Part paid', 'unpaid' => 'Not paid'];
    $lineStatus = fn (array $line) => $line['outstanding'] <= 0
        ? ($line['paid_office'] <= 0 && $line['paid_driver'] > 0 ? 'paid_to_driver' : 'closed')
        : ($line['paid'] > 0 ? 'partial' : 'unpaid');
    $owed = max(0, $block['balance']);
    $all = [
        ...array_map(fn (array $line) => [...$line, 'old' => false], $block['orders'] ?? []),
        ...array_map(fn (array $line) => [...$line, 'old' => true], $block['earlier']),
    ];
    $before = $block['earlier_outstanding'] + $block['opening_outstanding'];
@endphp
{{-- One table, so the name stays on the page of its lines (a very long list may go on over the page). --}}
<table class="lines" @if (count($all) + count($block['open']) <= 10) style="page-break-inside: avoid;" @endif><tr>
    <td class="head" width="40%" align="{{ $start }}">
        <span class="who">{{ $loop->iteration }}. {{ $customer['name'] }}</span>
        @if ($customer['over_limit']) <span class="bad b small">{{ __('Over limit') }}</span>@endif
        <br><span dir="ltr">{{ $customer['phone_display'] }}</span>
        @if ($customer['address'] || $customer['area'])<br><span class="small">{{ implode(', ', array_filter([$customer['address'], $customer['area']])) }}</span>@endif
        @if ($block['last_delivery'] ?? null)<br><span class="small">{{ __('Last delivery :date', ['date' => P::day($block['last_delivery'])]) }}</span>@endif
    </td>
    <td class="head" colspan="2" align="{{ $end }}">
        <span class="small">{{ $block['balance'] < 0 ? __('Paid in advance') : __('Total receivable') }}</span><br>
        <span class="who {{ $block['balance'] > 0 ? 'bad' : 'good' }}">{{ P::money(abs($block['balance'])) }}</span>
        @if (isset($block['day']))<br><span class="small b">{{ __($statuses[$block['day']['status']]) }}</span>@endif
        @if ($before > 0)<br><span class="small">{{ __('Receivable from before · :amount', ['amount' => P::money($before)]) }}</span>@endif
        @if ($block['expected'] > 0)<br><span class="small">{{ __('After this delivery') }}: <b>{{ P::money($block['balance'] + $block['expected']) }}</b></span>@endif
    </td>
    <td class="head" colspan="2" align="{{ $start }}"><span class="write">@if ($owed > 0 || $block['expected'] > 0){{ __('Received') }}: ____________<br>{{ __('Cash / bank') }}: __________ @endif</span></td>
</tr>
@if ($all !== [] || $block['open'] !== [] || $block['opening_outstanding'] > 0)
        <tr>
            <th width="40%" align="{{ $start }}">{{ __('Delivery') }}</th>
            <th width="15%" align="{{ $end }}">{{ __('Bill') }}</th>
            <th width="15%" align="{{ $end }}">{{ __('Paid to driver') }}</th>
            <th width="15%" align="{{ $end }}">{{ __('Collected') }}</th>
            <th width="15%" align="{{ $end }}">{{ __('Left to pay') }}</th>
        </tr>
        @foreach ($block['open'] as $order)
            <tr>
                <td align="{{ $start }}">
                    <b>{{ $order['number'] }}</b> · <span class="tag">{{ __('Still to be delivered') }}</span>@if ($order['driver']) · {{ $order['driver'] }}@endif
                    @foreach ($order['items'] as $item)<br>{{ P::type($item['poultry_type']) }} {{ P::delivery($item['poultry_type'], $item['quantity'], $item['kg_per_maund']) }}@if ($item['rate'] !== null) × {{ P::rate($item['poultry_type'], $item['rate']) }}@endif @endforeach
                    @if ($order['note'])<br><span class="note">{{ $order['note'] }}</span>@endif
                </td>
                <td align="{{ $end }}" class="b">{{ P::money($order['expected']) }}</td>
                <td></td><td></td><td></td>
            </tr>
        @endforeach
        @foreach ($all as $line)
            <tr>
                <td align="{{ $start }}">
                    <b>{{ $line['number'] }}</b> · {{ P::day($line['delivery_date']) }}@if ($line['old']) <span class="small">({{ __(':days days ago', ['days' => $line['days_ago']]) }})</span>@endif · <span class="small b">{{ __($statuses[$lineStatus($line)]) }}</span>@if ($line['driver'] ?? null) · {{ $line['driver'] }}@endif
                    @foreach ($line['items'] as $item)<br>{{ P::type($item['poultry_type']) }} {{ P::delivery($item['poultry_type'], $item['quantity'], $item['kg_per_maund']) }}@if ($item['rate'] !== null) × {{ P::rate($item['poultry_type'], $item['rate']) }}@endif @endforeach
                    @if ($line['deducted'] > 0)
                        <br><span class="bad">{{ __('Dead birds') }}: @foreach ($line['items'] as $item)@if ($item['dead_quantity'] > 0){{ P::qty($item['poultry_type'], $item['dead_quantity'], $item['dead_weight']) }} @endif @endforeach −{{ P::money($line['deducted']) }}</span>
                        @if ($line['dead_note'])<span class="note">“{{ $line['dead_note'] }}”</span>@endif
                    @endif
                    @if ($line['waiting'] > 0)<br><span class="tag">{{ __(':amount waiting to clear', ['amount' => P::money($line['waiting'])]) }}</span>@endif
                </td>
                <td align="{{ $end }}" class="b">{{ P::money($line['total']) }}</td>
                <td align="{{ $end }}">{{ P::money($line['paid_driver']) }}</td>
                <td align="{{ $end }}">{{ P::money($line['paid_office']) }}@if ($line['paid_credit'] > 0)<br><span class="small">{{ __('From their credit') }} {{ P::money($line['paid_credit']) }}</span>@endif</td>
                <td align="{{ $end }}" class="b {{ $line['outstanding'] > 0 ? 'bad' : 'good' }}">{{ P::money($line['outstanding']) }}</td>
            </tr>
        @endforeach
        @if ($block['opening_outstanding'] > 0)
            <tr>
                <td align="{{ $start }}"><b>{{ __('Old balance') }}</b> <span class="small">{{ __('From before the system') }}</span></td>
                <td></td><td></td><td></td>
                <td align="{{ $end }}" class="b bad">{{ P::money($block['opening_outstanding']) }}</td>
            </tr>
        @endif
@endif
</table>
