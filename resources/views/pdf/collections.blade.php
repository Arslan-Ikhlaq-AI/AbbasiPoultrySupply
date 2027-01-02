{{-- The Munshi's list of a day as a PDF (mPDF). The same list on the screen is pages/collections/index.tsx; here also what is still to be delivered, and room to write. --}}
@php
    use App\Support\PaperText as P;
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
    $day = P::day($date);
@endphp
<style>
    @include('pdf.theme-css')
    @include('pdf.paper-css')
    .lines { width: 100%; margin-top: 3.5mm; }
    .lines td, .lines th { border-bottom: 0.2mm solid #e2e6ee; padding: 1.3mm 1.5mm; vertical-align: top; font-size: 9pt; }
    .lines td.head { background-color: #edf0f6; padding: 2mm; }
    .lines th { font-size: 7.5pt; color: #5a6479; font-weight: bold; }
</style>
@include('pdf.footer', ['name' => 'foot', 'date' => $day])
@include('pdf.heading', ['title' => __('Munshi collection list')])

<table class="tiles"><tr>
    <td width="25%" align="{{ $start }}"><span class="small">{{ __('Delivered :day', ['day' => $day]) }}</span><br><span class="big">{{ P::money($totals['sales']) }}</span><br><span class="small">{{ __(':customers customers · :orders deliveries', ['customers' => $totals['customers'], 'orders' => $totals['orders']]) }}@if ($totals['deducted'] > 0)<br>{{ __('After :amount off for dead birds', ['amount' => P::money($totals['deducted'])]) }}@endif</span></td>
    <td width="25%" align="{{ $start }}"><span class="small">{{ __('Paid to the driver') }}</span><br><span class="big good">{{ P::money($totals['paid_driver']) }}</span><br><span class="small">{{ __(':closed of :customers customers paid in full', ['closed' => $totals['customers_closed'], 'customers' => $totals['customers']]) }}</span></td>
    <td width="25%" align="{{ $start }}"><span class="small">{{ __('Still due for the day') }}</span><br><span class="big {{ $totals['day_outstanding'] > 0 ? 'bad' : 'good' }}">{{ P::money($totals['day_outstanding']) }}</span>@if ($totals['paid_office'] > 0)<br><span class="small">{{ __('You already collected :amount', ['amount' => P::money($totals['paid_office'])]) }}</span>@endif</td>
    <td width="25%" align="{{ $start }}"><span class="small">{{ __('Total receivable now') }}</span><br><span class="big">{{ P::money($totals['all_outstanding']) }}</span><br><span class="small">{{ __('Collected today :amount', ['amount' => P::money($totals['collected_today'])]) }}@if ($totals['expected'] > 0)<br>{{ __('Still to be delivered') }}: {{ P::money($totals['expected']) }}@endif</span></td>
</tr></table>

@if ($drivers['rows'] !== [])
    <div class="sec">{{ __('Money with the drivers') }}</div>
    <table class="grid">
        <thead><tr>
            <th align="{{ $start }}">{{ __('Driver') }}</th><th align="{{ $end }}">{{ __('Received') }}</th><th align="{{ $end }}">{{ __('Cash') }}</th><th align="{{ $end }}">{{ __('Other') }}</th><th align="{{ $end }}">{{ __('Handed in') }}</th>
        </tr></thead>
        @foreach ($drivers['rows'] as $driver)
            <tr>
                <td align="{{ $start }}" class="b">{{ $driver['name'] ?? __('Delivered from the office') }}</td>
                <td align="{{ $end }}">{{ P::money($driver['received']) }}</td>
                <td align="{{ $end }}">{{ P::money($driver['cash']) }}</td>
                <td align="{{ $end }}">{{ P::money($driver['other']) }}</td>
                <td align="{{ $end }}">@if ($driver['handed_over'] === null){{ __('Not handed in yet') }}@else{{ P::money($driver['handed_over']) }}@if ($driver['difference'] < 0) <span class="bad b">{{ __('Short :amount', ['amount' => P::money(-$driver['difference'])]) }}</span>@endif @endif</td>
            </tr>
        @endforeach
    </table>
@endif

<div class="sec">{{ __('Delivered on :date', ['date' => $day]) }} ({{ count($delivered) }})</div>
@forelse ($delivered as $block)
    @include('pdf.collection-customer')
@empty
    <p class="small">{{ __('Nothing was delivered on this day') }}</p>
@endforelse

@if ($coming !== [])
    <div class="sec">{{ __('Still to be delivered on :date', ['date' => $day]) }} ({{ count($coming) }})</div>
    <div class="small">{{ __('Receivable from before') }}: {{ P::money($totals['coming_outstanding']) }}</div>
    @foreach ($coming as $block)
        @include('pdf.collection-customer')
    @endforeach
@endif

<div class="sec">{{ __('Other receivables') }} ({{ count($others) }})</div>
@if ($others === [])
    <p class="small">{{ __('No other receivables.') }}</p>
@else
    <div class="small">{{ __('No delivery on this day, but money is still receivable from before: :amount from :count customers.', ['amount' => P::money($totals['others_outstanding']), 'count' => $totals['others']]) }}</div>
    @foreach ($others as $block)
        @include('pdf.collection-customer')
    @endforeach
@endif
