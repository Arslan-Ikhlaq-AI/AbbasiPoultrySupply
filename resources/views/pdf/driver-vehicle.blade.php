{{-- "In the vehicle": what came on, what went off, what is left, and what was left after every order (components/driver/vehicle-stock.tsx). --}}
@php use App\Support\PaperText as P; @endphp
@php
    $types = collect($stock['types'])->filter(fn (array $row) => collect($row)->except(['poultry_type', 'unit'])->contains(fn ($value) => (float) $value !== 0.0))->values();
    // label, key, sign, key of the weight (true = on the customer's scale, null = as collected), always shown
    $lines = [
        ['Collected from vendors', 'collected', '+', null, true],
        ['Loaded from warehouse', 'loaded', '+', null, true],
        ['Taken over from another driver', 'taken_over', '+', true, false],
        ['Delivered', 'delivered', '−', 'delivered_weight', true],
        ['Returned to warehouse', 'returned', '−', true, false],
        ['Given back to vendor', 'vendor_return', '−', true, false],
        ['Lost', 'lost', '−', 'lost_weight', false],
        ['Given to another driver', 'handed_over', '−', true, false],
        ['Left in vehicle', 'on_vehicle', '', true, true],
        ['Still to collect', 'to_collect', '', null, false],
        ['Still to deliver', 'to_deliver', '', 'to_deliver_weight', false],
    ];
    $kinds = [
        'collected' => 'Collected from vendor', 'loaded' => 'Loaded from warehouse', 'taken_over' => 'Taken over from another driver',
        'delivered' => 'Delivered', 'returned' => 'Returned to warehouse', 'vendor_return' => 'Given back to vendor',
        'loss' => 'Lost', 'handed_over' => 'Given to another driver',
    ];
    $show = fn (string $type, float $quantity, $weight, array $row = []) => match (true) {
        $weight === null => P::qty($type, $quantity),
        $weight === true => P::delivery($type, $quantity),
        default => P::qty($type, $quantity, $row[$weight]),
    };
@endphp
@if ($types->isNotEmpty())
    <div class="sec">3. {{ __('In the vehicle') }}</div>
    <table class="grid">
        <thead><tr>
            <th align="{{ $start }}">&nbsp;</th>
            @foreach ($types as $row)<th align="{{ $end }}">{{ P::type($row['poultry_type']) }}</th>@endforeach
        </tr></thead>
        <tbody>
        @foreach ($lines as [$label, $key, $sign, $weight, $always])
            @continue(! $always && $types->every(fn (array $row) => (float) $row[$key] === 0.0))
            <tr @if ($key === 'on_vehicle') class="total" @endif>
                <td align="{{ $start }}">{{ __($label) }}</td>
                @foreach ($types as $row)
                    <td align="{{ $end }}" class="b">{{ (float) $row[$key] === 0.0 ? '0' : $sign.' '.$show($row['poultry_type'], (float) $row[$key], $weight, $row) }}</td>
                @endforeach
            </tr>
        @endforeach
        @if ($types->contains(fn (array $row) => $row['unit'] === 'kg' && $row['standard_loss'] + $row['lost_weight'] > 0))
            <tr>
                <td align="{{ $start }}">{{ __('Weight loss in all') }}</td>
                @foreach ($types as $row)
                    <td align="{{ $end }}" class="b">{{ $row['unit'] === 'kg' ? rtrim(rtrim(number_format($row['standard_loss'] + $row['lost_weight'], 2), '0'), '.').' '.__('kg') : '' }}</td>
                @endforeach
            </tr>
        @endif
        </tbody>
    </table>
    @if ($types->contains(fn (array $row) => $row['on_vehicle'] < 0))
        <p class="bad b">{{ __('More was delivered than was collected or loaded. Tell the office.') }}</p>
    @endif
@endif

@if ($stock['steps'] !== [])
    <div class="sec">{{ __('Left after every order') }}</div>
    <table class="grid" repeat_header="1">
        <thead><tr>
            <th width="12%" align="{{ $start }}">{{ __('Time') }}</th>
            <th width="36%" align="{{ $start }}">{{ __('What happened') }}</th>
            <th width="26%" align="{{ $start }}">{{ __('Quantity') }}</th>
            <th width="26%" align="{{ $start }}">{{ __('Left in vehicle') }}</th>
        </tr></thead>
        <tbody>
        @foreach ($stock['steps'] as $step)
            <tr>
                <td align="{{ $start }}" class="small">{{ P::time($step['at']) }}</td>
                <td align="{{ $start }}"><b>{{ $step['name'] ?? __($kinds[$step['kind']]) }}</b>@if ($step['name'])<br><span class="small">{{ __($kinds[$step['kind']]) }}</span>@endif</td>
                <td align="{{ $start }}">@foreach ($step['changes'] as $change)<span class="{{ $change['quantity'] < 0 ? 'bad' : 'good' }}">{{ P::type($change['poultry_type']) }} {{ $change['quantity'] < 0 ? '−' : '+' }} {{ in_array($step['kind'], ['collected', 'loaded'], true) ? P::qty($change['poultry_type'], abs($change['quantity'])) : P::qty($change['poultry_type'], abs($change['quantity']), $change['weight'] ?? null) }}</span>@if (! $loop->last)<br>@endif @endforeach</td>
                <td align="{{ $start }}">@foreach ($step['left'] as $left){{ P::type($left['poultry_type']) }} {{ P::delivery($left['poultry_type'], $left['quantity']) }}@if (! $loop->last)<br>@endif @endforeach</td>
            </tr>
        @endforeach
        </tbody>
    </table>
@endif
