{{-- The customers in route order: who, where, what they get at which rate, the money, and what was done. --}}
@php use App\Support\PaperText as P; @endphp
@if ($deliveries === [])
    <p class="small">{{ __('No deliveries yet.') }}</p>
@else
    @php $isOpen = fn (array $o) => \App\Enums\OrderStatus::from($o['status'])->isOpen(); @endphp
    @php $isDelivered = fn (array $o) => \App\Enums\OrderStatus::from($o['status'])->isDelivered(); @endphp
    <table class="grid" repeat_header="1">
        <thead><tr>
            <th width="5%" align="center">#</th>
            <th width="32%" align="{{ $start }}">{{ __('Customer') }}</th>
            <th width="24%" align="{{ $start }}">{{ __('Order') }}</th>
            <th width="14%" align="{{ $end }}">{{ __('Bill') }}</th>
            <th width="25%" align="{{ $start }}">{{ __('Delivered') }}</th>
        </tr></thead>
        <tbody>
        @foreach ($deliveries as $order)
            @php
                $customer = $order['customer'];
                $kgOf = collect($order['items'])->pluck('kg_per_maund', 'poultry_type');
                $split = $order['split'];
                $part = fn (array $row, ?float $quantity = null) => P::type($row['poultry_type']).' '.P::delivery($row['poultry_type'], $quantity ?? $row['quantity'], $kgOf[$row['poultry_type']] ?? null);
            @endphp
            <tr>
                <td align="center" class="big">{{ $loop->iteration }}</td>
                <td align="{{ $start }}">
                    <span class="who">{{ $customer['name'] }}</span> <span class="small">{{ $order['number'] }}</span>
                    <br><span dir="ltr">{{ $customer['phone_display'] }}</span>
                    @if ($customer['address'] || $customer['area'])<br><span class="small">{{ implode(', ', array_filter([$customer['address'], $customer['area']])) }}</span>@endif
                    @if ($order['note'])<br><span class="note">{{ $order['note'] }}</span>@endif
                    @if ($split)
                        @if ($split['parts'] > 1)<br><span class="tag">{{ __('Part :part of :parts', ['part' => $split['part'], 'parts' => $split['parts']]) }}</span>@endif
                        @foreach ($split['others'] as $other)
                            <br><span class="small">{{ __(':number: :quantity with :name', ['number' => $other['number'], 'quantity' => implode(', ', array_map($part, $other['items'])), 'name' => $other['driver'] ?? __('no driver yet')]) }}</span>
                        @endforeach
                        @foreach ($split['gives'] as $cover)
                            <br><span class="small">{{ __($cover['given'] === null ? ':quantity of this is for :name, who was short here. It is not your own loss.' : ':quantity was given for :name, who was short here. It is not the loss of this driver.', ['quantity' => $part($cover, $cover['given']), 'name' => $cover['driver'] ?? __('another driver')]) }}</span>
                        @endforeach
                        @foreach ($split['covered'] as $cover)
                            <br><span class="small">{{ __($cover['given'] === null ? ':quantity was short here. :name brings it. The loss stays with this trip.' : ':quantity was short here. :name gave it. The loss stays with this trip.', ['quantity' => $part($cover, $cover['given']), 'name' => $cover['driver'] ?? __('another driver')]) }}</span>
                        @endforeach
                        @foreach ($split['rest'] as $rest)
                            <br><span class="small bad">{{ __('Still missing') }}: {{ $part($rest) }}</span>
                        @endforeach
                    @endif
                </td>
                <td align="{{ $start }}">
                    @foreach ($order['items'] as $item)
                        <b>{{ P::type($item['poultry_type']) }}</b><br><span class="big">{{ P::qty($item['poultry_type'], $item['quantity'], $item['delivery_weight']) }}</span>
                        <br><span class="small">@if ($item['rate'] === null){{ __('Rate not set yet') }}@else{{ P::rate($item['poultry_type'], $item['billed_rate']) }}@if ($item['discount'] > 0) ({{ __('Discount') }} {{ P::rate($item['poultry_type'], $item['discount']) }})@endif @endif</span>
                        @if (! $loop->last)<br>@endif
                    @endforeach
                    @if ($order['rate_pending'])<br><span class="tag">{{ __("The day's rate is not set yet") }}</span>@endif
                </td>
                <td align="{{ $end }}">
                    @if ($isDelivered($order))
                        <span class="big">{{ P::money($order['total_amount']) }}</span>
                        @if ($order['dead_amount'] > 0)<br><span class="small bad">{{ __('Dead birds') }} −{{ P::money($order['dead_amount']) }}</span>@endif
                    @elseif ($isOpen($order))
                        <span class="big">{{ P::money($order['estimated_amount']) }}</span><br><span class="small">{{ __('Money to take') }}</span>
                    @endif
                </td>
                <td align="{{ $start }}">
                    @if ($isDelivered($order))
                        @foreach ($order['items'] as $item)
                            <span class="good"><b>{{ P::type($item['poultry_type']) }}</b> {{ P::qty($item['poultry_type'], $item['delivered_quantity'], $item['delivered_weight']) }}</span><br>
                        @endforeach
                        <span class="small">{{ __($order['status_label']) }}@if ($order['delivered_at']) · {{ P::time($order['delivered_at']) }}@endif
                        <br>{{ __('Money received') }}: <b>{{ P::money($order['paid_amount']) }}</b>
                        @if ($order['outstanding'] > 0)<br>{{ __('Left to pay') }}: <b class="bad">{{ P::money($order['outstanding']) }}</b>@endif</span>
                    @elseif ($isOpen($order))
                        <span class="write">{{ __('Given') }}: ____________<br>{{ __('Money') }}: ____________</span>
                        @if ($order['trip_id'] && ! $order['sent_at'])<br><span class="tag">{{ __('Not on the driver app yet') }}</span>
                        @elseif ($order['status'] === 'in_transit')<br><span class="tag">{{ __('On the way') }}</span>@endif
                    @else
                        <span class="bad b">{{ __('Not delivered') }}</span>
                        @if ($order['failure_reason'])<br><span class="note">{{ __($order['failure_reason']) }}</span>@endif
                    @endif
                </td>
            </tr>
        @endforeach
        @php $lines = collect($deliveries)->flatMap(fn (array $o) => collect($o['items'])->map(fn (array $i) => [...$i, 'gone' => $isDelivered($o)]))->groupBy('poultry_type'); @endphp
        @foreach ($lines as $type => $rows)
            <tr @if ($loop->first) class="total" @endif>
                <td></td>
                <td align="{{ $start }}" class="b">{{ __('Total') }} · {{ P::type($type) }}</td>
                <td align="{{ $start }}" class="b">{{ P::qty($type, $rows->sum('quantity'), $rows->sum('delivery_weight')) }}</td>
                <td align="{{ $end }}" class="b">@if ($loop->first){{ P::money(collect($deliveries)->sum(fn (array $o) => $isDelivered($o) ? $o['total_amount'] : ($isOpen($o) ? $o['estimated_amount'] : 0))) }}@endif</td>
                <td align="{{ $start }}" class="b">{{ $rows->where('gone', true)->isEmpty() ? '' : P::qty($type, $rows->where('gone', true)->sum('delivered_quantity'), $rows->where('gone', true)->sum('delivered_weight')) }}</td>
            </tr>
        @endforeach
        </tbody>
    </table>
@endif
