{{-- The customer report as a PDF (mPDF). The same sheet on the screen is components/reports/customer-statement.tsx. --}}
@php
    $money = fn ($value) => $value === null ? '' : rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
    $wide = count($columns) > 8;
    $before = array_search('amount', array_keys($columns), true);
    // Figures stand under each other; words start at the side the language starts.
    $figures = ['weight', 'rate', 'discount', 'dead', 'item_amount', 'amount', 'payment', 'balance'];
    $align = fn (string $key) => in_array($key, $figures, true) ? $end : $start;
    $free = ['driver', 'note', 'taken_by', 'method'];
@endphp
<style>
    @include('pdf.theme-css')
    .grid { margin-top: 4mm; }
    @if ($wide)
        body { font-size: 9.5pt; }
        .grid td, .grid th { padding: 1.8mm 1mm; }
    @endif
</style>
@include('pdf.footer', ['name' => 'foot', 'about' => $customer->name, 'date' => $period])
@include('pdf.heading', ['title' => __('Customer report')])

<table width="100%"><tr>
    <td align="{{ $start }}" style="vertical-align: top;">
        <div class="name">{{ __('Customer') }}: {{ $customer->name }}</div>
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
        @foreach ($columns as $key => $label)<th align="{{ $align($key) }}" @if ($wide && in_array($key, $free, true)) style="width: {{ $key === 'method' ? 30 : 22 }}mm;" @endif>{{ __($label) }}</th>@endforeach
    </tr></thead>
    <tbody>
        @if ($statement['opening'] != 0)
            <tr>
                <td colspan="{{ $before }}" align="{{ $start }}">{{ __('Previous balance') }}</td>
                @foreach (array_slice(array_keys($columns), $before) as $key)
                    <td align="{{ $end }}">{{ $key === 'balance' ? $money($statement['opening']) : '' }}</td>
                @endforeach
            </tr>
        @endif
        @forelse ($statement['rows'] as $row)
            <tr>
                @foreach (array_keys($columns) as $key)
                    @if ($key === 'date')
                        <td align="{{ $start }}" style="white-space: nowrap;">{{ \Illuminate\Support\Carbon::parse($row['date'])->format('d-m-Y') }}</td>
                    @elseif (in_array($key, ['amount', 'payment', 'balance'], true))
                        <td align="{{ $end }}">{{ $money($row[$key]) }}</td>
                    @else
                        <td align="{{ $align($key) }}" @if (! in_array($key, $free, true)) style="white-space: nowrap;" @endif>@foreach ($row['lines'][$key] as $line){{ $line }}@if (! $loop->last)<br>@endif @endforeach</td>
                    @endif
                @endforeach
            </tr>
        @empty
            <tr><td colspan="{{ count($columns) }}" align="center">{{ __('Nothing in these days with these filters.') }}</td></tr>
        @endforelse
        <tr class="total">
            <td colspan="{{ $before }}" align="{{ $start }}">{{ __('Total') }}</td>
            @foreach (array_slice(array_keys($columns), $before) as $key)
                <td align="{{ $end }}">{{ ['amount' => $money($statement['amount']), 'payment' => $money($statement['payment']), 'balance' => $money($statement['closing'])][$key] ?? '' }}</td>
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
