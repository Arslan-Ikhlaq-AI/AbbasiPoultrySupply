{{-- The vendors to collect from: who, where (also the farm), how much, and what was collected. No purchase rates: drivers only see quantities. --}}
@php use App\Support\PaperText as P; @endphp
@if ($pickups === [])
    <p class="small">{{ __('Nothing to collect yet.') }}</p>
@else
    <table class="grid" repeat_header="1">
        <thead><tr>
            <th width="6%" align="center">#</th>
            <th width="46%" align="{{ $start }}">{{ __('Vendor') }}</th>
            <th width="26%" align="{{ $start }}">{{ __('To collect') }}</th>
            <th width="22%" align="{{ $start }}">{{ __('Collected') }}</th>
        </tr></thead>
        <tbody>
        @foreach ($pickups as $pickup)
            @php
                $type = $pickup['poultry_type'];
                $vendor = $pickup['vendor'];
                $claim = $pickup['guarantee'];
            @endphp
            <tr>
                <td align="center" class="big">{{ $loop->iteration }}</td>
                <td align="{{ $start }}">
                    <span class="who">{{ $vendor['name'] }}</span>
                    <br><span dir="ltr">{{ $vendor['phone_display'] }}</span>@if ($vendor['contact_person']) · {{ $vendor['contact_person'] }}@endif
                    @if ($vendor['location'])<br><span class="small">{{ $vendor['location'] }}</span>@endif
                    @if ($pickup['farm'])
                        <br><span class="tag">{{ __('Collect from this farm') }}:</span>
                        {{ implode(', ', array_filter([$pickup['farm']['name'], $pickup['farm']['address']])) }}
                        @if ($pickup['farm']['phone_display']) <span dir="ltr">{{ $pickup['farm']['phone_display'] }}</span>@endif
                    @endif
                    @if ($pickup['note'])<br><span class="note">{{ $pickup['note'] }}</span>@endif
                </td>
                <td align="{{ $start }}">
                    <b>{{ P::type($type) }}</b><br><span class="big">{{ P::qty($type, $pickup['quantity']) }}</span>
                    @if ($pickup['on_guarantee'])<br><span class="tag">{{ __('On guarantee') }}</span>@endif
                </td>
                <td align="{{ $start }}">
                    @if ($pickup['status'] === 'collected')
                        <span class="good b">{{ P::qty($type, $pickup['collected_quantity'] ?? $pickup['quantity']) }}</span>
                        @if ($pickup['collected_at'])<br><span class="small">{{ P::time($pickup['collected_at']) }}</span>@endif
                        @if ($claim && $claim['finished'])
                            <br><span class="small">{{ __('Delivered') }}: {{ P::qty($type, $claim['delivered']) }}
                            @if ($claim['warehouse'] > 0)<br>{{ __('Warehouse') }}: {{ P::qty($type, $claim['warehouse']) }}@endif
                            @if ($claim['died'] > 0)<br>{{ __('Dead / lost') }}: {{ P::qty($type, $claim['died']) }}@endif
                            @if ($claim['given_back'] > 0)<br>{{ __('Given back to vendor') }}: {{ P::qty($type, $claim['given_back']) }}@endif</span>
                        @elseif ($claim)
                            <br><span class="tag">{{ __('Guarantee not finished') }}</span>
                        @endif
                    @else
                        <span class="write">______________</span>
                        @if (! $pickup['sent_at'])<br><span class="tag">{{ __('Not on the driver app yet') }}</span>@endif
                    @endif
                </td>
            </tr>
        @endforeach
        @foreach (collect($pickups)->groupBy('poultry_type') as $type => $rows)
            <tr @if ($loop->first) class="total" @endif>
                <td></td>
                <td align="{{ $start }}" class="b">{{ __('Total') }} · {{ P::type($type) }}</td>
                <td align="{{ $start }}" class="b">{{ P::qty($type, $rows->sum('quantity')) }}</td>
                <td align="{{ $start }}" class="b">{{ $rows->sum('collected_quantity') > 0 ? P::qty($type, $rows->sum('collected_quantity')) : '' }}</td>
            </tr>
        @endforeach
        </tbody>
    </table>
@endif
