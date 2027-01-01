{{-- One day sheet ($sheet), under the heading. Used by day-sheets and full-day; its style is day-sheet-css. --}}
@php
    use App\Enums\PoultryType;

    $types = PoultryType::cases();
    // Broiler is "Maund / Kg", as its figures are written: "10 / 400".
    // The left-to-right marks keep maund on the left in Urdu too.
    $unit = fn (PoultryType $type) => implode("\u{200E} / \u{200E}", array_unique([__($type->tradeUnit()->heading()), __($type->baseUnit()->heading())]));
    $day = \Illuminate\Support\Carbon::parse($sheet['date'])->format('d-m-Y');
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
@endphp

<table width="100%"><tr>
    <td width="46%" style="vertical-align: top;">
        <table class="info" width="100%">
            <tr>
                <td class="b" width="26mm">{{ __('Date') }}:</td>
                <td>{{ $day }}</td>
            </tr>
            <tr>
                <td class="b">{{ __('Sale rate') }}:</td>
                <td>
                    @forelse ($sheet['sale_rates'] as $rate)
                        @if (count($sheet['sale_rates']) > 1){{ __(PoultryType::from($rate['type'])->label()) }} @endif{{ $money($rate['rate']) }}@if (! $loop->last)<br>@endif
                    @empty
                        -
                    @endforelse
                </td>
            </tr>
            <tr>
                <td class="b">{{ __('Vehicle') }}:</td>
                <td>{{ implode(', ', $sheet['vehicles']) ?: '-' }}</td>
            </tr>
        </table>
    </td>
    <td width="54%" style="vertical-align: top;">
        <table class="grid top" width="100%">
            <tr>
                <th width="22%"></th>
                @foreach ($types as $type)<th width="26%" align="center">{{ __($type->label()) }}<br><span class="unit"><bdi dir="ltr">{{ $unit($type) }}</bdi></span></th>@endforeach
            </tr>
            <tr>
                <td class="side" align="{{ $start }}">{{ __('Supplier') }}</td>
                @foreach ($types as $type)
                    <td align="center">@foreach ($sheet['bought'][$type->value]['suppliers'] ?? [] as $name){{ $name }}@if (! $loop->last)<br>@endif @endforeach</td>
                @endforeach
            </tr>
            <tr>
                <td class="side" align="{{ $start }}">{{ __('Weight') }}</td>
                @foreach ($types as $type)<td align="center"><bdo dir="ltr">{{ $sheet['bought'][$type->value]['weight'] ?? '' }}</bdo></td>@endforeach
            </tr>
            <tr>
                <td class="side" align="{{ $start }}">{{ __('Amount') }}</td>
                @foreach ($types as $type)<td align="center">{{ isset($sheet['bought'][$type->value]) ? $money($sheet['bought'][$type->value]['amount']) : '' }}</td>@endforeach
            </tr>
        </table>
    </td>
</tr></table>

<table class="grid main">
    <thead><tr>
        <th width="38%" align="{{ $start }}">{{ __('Customer') }}</th>
        @foreach ($types as $type)<th width="14%" align="center">{{ __($type->label()) }}<br><span class="unit"><bdi dir="ltr">{{ $unit($type) }}</bdi></span></th>@endforeach
        <th width="20%" align="{{ $end }}">{{ __('Amount') }}</th>
    </tr></thead>
    <tbody>
        @forelse ($sheet['customers'] as $customer)
            <tr>
                <td align="{{ $start }}">{{ $customer['name'] }}</td>
                @foreach ($types as $type)<td align="center"><bdo dir="ltr">{{ $customer['quantities'][$type->value] }}</bdo></td>@endforeach
                <td align="{{ $end }}">{{ $money($customer['amount']) }}</td>
            </tr>
        @empty
            <tr><td colspan="5" align="center">{{ __('Nothing was delivered on this day.') }}</td></tr>
        @endforelse
        <tr class="total">
            <td align="{{ $start }}">{{ __('Loss') }}</td>
            @foreach ($types as $type)<td align="center"><bdo dir="ltr">{{ $sheet['loss']['quantities'][$type->value] }}</bdo></td>@endforeach
            <td align="{{ $end }}">{{ $sheet['loss']['amount'] > 0 ? $money($sheet['loss']['amount']) : '' }}</td>
        </tr>
    </tbody>
</table>

<table class="grid" style="width: 46%; margin-top: 6mm;">
    <thead><tr><th align="{{ $start }}">{{ __('Expenses') }}</th><th align="{{ $end }}">{{ __('Amount') }}</th></tr></thead>
    @foreach ($sheet['expenses'] as $expense)
        <tr>
            <td align="{{ $start }}">{{ $expense['name'] }}</td>
            <td align="{{ $end }}">{{ $money($expense['amount']) }}</td>
        </tr>
    @endforeach
    <tr class="total">
        <td align="{{ $start }}">{{ __('Total') }}</td>
        <td align="{{ $end }}">{{ $money($sheet['totals']['expense']) }}</td>
    </tr>
</table>

@php($net = $sheet['totals']['net_profit'])
<table width="100%" style="margin-top: 6mm; page-break-inside: avoid;"><tr>
    <td width="46%">
        <table class="grid" width="100%">
            @foreach (['Total sale' => 'sale', 'Total purchase' => 'purchase', 'Gross profit' => 'gross_profit', 'Expense' => 'expense'] as $label => $key)
                <tr>
                    <td class="side" align="{{ $start }}">{{ __($label) }}</td>
                    <td align="{{ $end }}">{{ $money($sheet['totals'][$key]) }}</td>
                </tr>
            @endforeach
        </table>
    </td>
    <td width="7%"></td>
    <td width="47%" style="vertical-align: bottom;">
        <table width="100%"><tr><td class="result {{ $net > 0 ? 'good' : ($net < 0 ? 'bad' : '') }}">{{ __('Profit / Loss') }} : {{ $money(abs($net)) }} {{ $net > 0 ? __('Profit') : ($net < 0 ? __('Loss') : '') }}</td></tr></table>
    </td>
</tr></table>
