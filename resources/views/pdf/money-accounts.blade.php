{{-- Where the money is ($accounts from MoneyService::accounts, $total = the total cash above it). The same on the screen is components/money/money-accounts.tsx. --}}
@php
    $money = fn ($value) => rtrim(rtrim(number_format((float) $value, 2), '0'), '.');
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
    // On paper only the accounts with money or something moved. All in cash: the sum above says it already.
    $rows = array_filter($accounts['rows'], fn (array $row) => $row['account'] === 'cash' || array_filter(array_diff_key($row, ['account' => 1, 'label' => 1])) !== []);
    $corrected = array_filter(array_column($accounts['rows'], 'corrected')) !== [];
    $columns = ['before' => __('Before'), 'received' => __('Received'), 'paid' => __('Paid out'), 'moved_in' => __('Moved in'), 'moved_out' => __('Moved out')]
        + ($corrected ? ['corrected' => __('Changed by hand')] : [])
        + ['balance' => __('Balance')];
    $difference = round($total - $accounts['totals']['balance'] - $accounts['waiting'], 2);
@endphp

@if (count($rows) > 1 || $accounts['waiting'] > 0 || $difference != 0)
<div style="height: 3mm;"></div>
<table class="grid accounts" style="page-break-inside: avoid;">
    <thead>
    <tr><th class="band" colspan="{{ count($columns) + 1 }}" align="{{ $start }}">{{ __('Cash and bank') }}</th></tr>
    <tr>
        <th align="{{ $start }}">{{ __('Account') }}</th>
        @foreach ($columns as $label)
            <th align="{{ $end }}">{{ $label }}</th>
        @endforeach
    </tr>
    </thead>
    <tbody>
        @foreach ($rows as $row)
            <tr>
                <td align="{{ $start }}">{{ __($row['label']) }}</td>
                @foreach ($columns as $key => $label)
                    <td align="{{ $end }}" @if ($key === 'balance') class="b" @endif><span dir="ltr">{{ $money($row[$key]) }}</span></td>
                @endforeach
            </tr>
        @endforeach
        <tr class="total">
            <td align="{{ $start }}">{{ __('Total') }}</td>
            @foreach ($columns as $key => $label)
                <td align="{{ $end }}"><span dir="ltr">{{ $money($accounts['totals'][$key]) }}</span></td>
            @endforeach
        </tr>
    </tbody>
</table>
@foreach ($accounts['moves'] as $move)
    <div class="small" style="margin-top: 1mm;">{{ __('Moved from :from to :to', ['from' => __($move['from_label']), 'to' => __($move['to_label'])]) }}: <span dir="ltr">{{ $money($move['amount']) }}</span></div>
@endforeach
@if ($accounts['waiting'] > 0)
    <div class="small" style="margin-top: 1mm;">{{ __('Waiting to clear, not in the bank yet') }}: <span dir="ltr">{{ $money($accounts['waiting']) }}</span></div>
@endif
@if ($difference != 0)
    <div class="small" style="margin-top: 1mm;">{{ __('Difference with the total cash') }}: <span dir="ltr">{{ $money($difference) }}</span></div>
@endif
@endif
