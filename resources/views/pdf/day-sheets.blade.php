{{-- The day sheet as a PDF (mPDF): one day per page. The same sheet on the screen is components/reports/day-sheet.tsx. --}}
@php
    use App\Enums\PoultryType;

    $types = PoultryType::cases();
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
@endphp
<style>
    body { color: #14245c; font-size: 10.5pt; }
    table { border-collapse: collapse; }
    .title { text-align: center; font-size: 20pt; font-weight: bold; }
    .rule { width: 82mm; margin: 1.5mm auto 7mm; border-top: 0.5mm solid #14245c; }
    .b { font-weight: bold; }
    .grid td, .grid th { border: 0.25mm solid #14245c; text-align: center; vertical-align: middle; }
    .grid th { font-weight: bold; background-color: #eef1f8; }
    .top td, .top th { padding: 1.7mm 1.5mm; font-size: 9.5pt; }
    .main { width: 100%; margin-top: 6mm; }
    .main td, .main th { padding: 2.3mm 2mm; }
    .info td { padding: 1.7mm 0; vertical-align: top; }
    .lines td { padding: 1.5mm 2mm; }
    .total td { border-top: 0.3mm solid #14245c; border-bottom: 0.3mm solid #14245c; font-weight: bold; padding: 2mm; }
    .result { border: 0.5mm solid #14245c; padding: 4mm; text-align: center; font-size: 13pt; font-weight: bold; }
</style>
<htmlpagefooter name="foot">
    <table width="100%" style="font-size: 8pt; color: #6b7698;"><tr>
        <td align="{{ $start }}">Abbasi Poultry Supply</td>
        <td align="{{ $end }}">{PAGENO} / {nbpg}</td>
    </tr></table>
</htmlpagefooter>
<sethtmlpagefooter name="foot" value="on" />

@foreach ($sheets as $sheet)
    @if (! $loop->first)
        <pagebreak />
    @endif

    <div class="title">{{ __('Day by day summary') }}</div>
    <div class="rule"></div>

    <table width="100%"><tr>
        <td width="46%" style="vertical-align: top;">
            <table class="info" width="100%">
                <tr>
                    <td class="b" width="26mm">{{ __('Date') }}:</td>
                    <td>{{ \Illuminate\Support\Carbon::parse($sheet['date'])->format('d-m-Y') }}</td>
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
                    @foreach ($types as $type)<th width="26%">{{ __($type->label()) }}</th>@endforeach
                </tr>
                <tr>
                    <td class="b">{{ __('Supplier') }}</td>
                    @foreach ($types as $type)
                        <td>@foreach ($sheet['bought'][$type->value]['suppliers'] ?? [] as $name){{ $name }}@if (! $loop->last)<br>@endif @endforeach</td>
                    @endforeach
                </tr>
                <tr>
                    <td class="b">{{ __('Weight') }}</td>
                    @foreach ($types as $type)<td>{{ $sheet['bought'][$type->value]['weight'] ?? '' }}</td>@endforeach
                </tr>
                <tr>
                    <td class="b">{{ __('Amount') }}</td>
                    @foreach ($types as $type)<td>{{ isset($sheet['bought'][$type->value]) ? $money($sheet['bought'][$type->value]['amount']) : '' }}</td>@endforeach
                </tr>
            </table>
        </td>
    </tr></table>

    <table class="grid main">
        <thead><tr>
            <th width="38%">{{ __('Customer') }}</th>
            @foreach ($types as $type)<th width="14%">{{ __($type->label()) }}</th>@endforeach
            <th width="20%">{{ __('Amount') }}</th>
        </tr></thead>
        <tbody>
            @forelse ($sheet['customers'] as $customer)
                <tr>
                    <td>{{ $customer['name'] }}</td>
                    @foreach ($types as $type)<td>{{ $customer['quantities'][$type->value] }}</td>@endforeach
                    <td>{{ $money($customer['amount']) }}</td>
                </tr>
            @empty
                <tr><td colspan="5">{{ __('Nothing was delivered on this day.') }}</td></tr>
            @endforelse
            <tr>
                <td class="b">{{ __('Loss') }}</td>
                @foreach ($types as $type)<td class="b">{{ $sheet['loss']['quantities'][$type->value] }}</td>@endforeach
                <td class="b">{{ $sheet['loss']['amount'] > 0 ? $money($sheet['loss']['amount']) : '' }}</td>
            </tr>
        </tbody>
    </table>

    <div class="b" style="font-size: 13pt; margin-top: 7mm; margin-bottom: 1.5mm;"><u>{{ __('Expenses') }}:</u></div>
    <table class="lines" width="46%" style="page-break-inside: avoid;">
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
    <table width="100%" style="margin-top: 7mm; page-break-inside: avoid;"><tr>
        <td width="46%">
            <table class="lines" width="100%">
                @foreach (['Total sale' => 'sale', 'Total purchase' => 'purchase', 'Gross profit' => 'gross_profit', 'Expense' => 'expense'] as $label => $key)
                    <tr>
                        <td class="b" align="{{ $start }}">{{ __($label) }}</td>
                        <td class="b" align="center">:</td>
                        <td align="{{ $end }}">{{ $money($sheet['totals'][$key]) }}</td>
                    </tr>
                @endforeach
            </table>
        </td>
        <td width="7%"></td>
        <td width="47%" style="vertical-align: bottom;">
            <table width="100%"><tr><td class="result">{{ __('Profit / Loss') }} : {{ $money(abs($net)) }} {{ $net > 0 ? __('Profit') : ($net < 0 ? __('Loss') : '') }}</td></tr></table>
        </td>
    </tr></table>
@endforeach
