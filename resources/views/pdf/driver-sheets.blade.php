{{--
    The driver's work of a day as a PDF (mPDF), each trip from its own page: all that the
    driver's app shows (pages/driver/index.tsx), with every stop open, and room to write by hand.
--}}
@php
    use App\Support\PaperText as P;
    $rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl';
    $start = $rtl ? 'right' : 'left';
    $end = $rtl ? 'left' : 'right';
    $hasWaiting = $waiting['pickups'] !== [] || $waiting['deliveries'] !== [];
@endphp
<style>
    @include('pdf.theme-css')
    @include('pdf.paper-css')
</style>

@foreach ($trips as $work)
    @if (! $loop->first)
        <pagebreak />
    @endif
    @php
        $trip = $work['trip'];
        $sum = $work['summary'];
        $day = P::day($trip['date']);
    @endphp
    @include('pdf.footer', ['name' => 'trip'.$loop->iteration, 'about' => $trip['label'], 'date' => $day])
    @include('pdf.heading', ['title' => __('Driver delivery list')])

    <table width="100%"><tr>
        <td align="{{ $start }}" style="vertical-align: top;">
            <div class="name">{{ $trip['driver']['name'] }} · {{ $trip['vehicle']['plate_number'] }}</div>
            <div class="small"><span dir="ltr">{{ $trip['driver']['phone_display'] }}</span>@if ($trip['vehicle']['name']) · {{ $trip['vehicle']['name'] }}@endif @if ($trip['vehicle']['capacity_kg']) · {{ number_format($trip['vehicle']['capacity_kg']) }} {{ __('kg') }}@endif</div>
            @if ($trip['shift_count'] > 1)
                <div class="small">{{ __('Driver :shift of :count on this vehicle', ['shift' => $trip['shift'], 'count' => $trip['shift_count']]) }}</div>
            @endif
            @if ($work['next_driver'])
                <div class="small">{{ __('After this trip the vehicle goes to :name.', ['name' => $work['next_driver']]) }}</div>
            @endif
            @if ($trip['note'])<div class="note">{{ $trip['note'] }}</div>@endif
        </td>
        <td align="{{ $end }}" class="small" style="vertical-align: top;">
            <b>{{ __('Trip :number', ['number' => $trip['trip_number']]) }}</b><br>
            {{ __('Delivery date') }}: <b>{{ $day }}</b><br>
            {{ __('Created date') }}: {{ P::day($trip['created_date']) }}
            @if ($trip['ended_at'])<br><b>{{ __('Trip ended') }}</b>@endif
        </td>
    </tr></table>

    <table class="tiles" style="margin-top: 3mm;"><tr>
        <td width="25%" align="{{ $start }}"><span class="small">{{ __('Collected from vendors') }}</span><br><span class="big">{{ $sum['pickups_done'] }} / {{ $sum['pickups_total'] }}</span></td>
        <td width="25%" align="{{ $start }}"><span class="small">{{ __('Delivered') }}</span><br><span class="big">{{ $sum['deliveries_done'] }} / {{ $sum['deliveries_total'] }}</span></td>
        <td width="25%" align="{{ $start }}"><span class="small">{{ __('Money to take') }}</span><br><span class="big">{{ P::money($sum['to_take']) }}</span></td>
        <td width="25%" align="{{ $start }}"><span class="small">{{ __('Money collected') }}</span><br><span class="big">{{ P::money($sum['collected']) }}</span></td>
    </tr></table>

    <div class="sec">1. {{ __('Collect from vendors') }}</div>
    @include('pdf.driver-pickups', ['pickups' => $work['pickups']])

    @if ($work['transfers'] !== [])
        <div class="sec">{{ __('From vehicle to vehicle') }}</div>
        <table class="grid">
            @foreach ($work['transfers'] as $transfer)
                @php
                    $takes = $transfer['to']['trip_id'] === $trip['id'];
                    $other = $takes ? $transfer['from'] : $transfer['to'];
                    $kg = $transfer['order']['kg_per_maund'] ?? null;
                @endphp
                <tr>
                    <td align="{{ $start }}">
                        <span class="who">{{ $takes ? __('Take from :name', ['name' => $other['driver']]) : __('Give to :name', ['name' => $other['driver']]) }}</span>
                        <br><span class="small">{{ $other['plate_number'] }} · <span dir="ltr">{{ \App\Support\PhoneNumber::display((string) $other['phone']) }}</span>@if ($transfer['order']) · {{ $transfer['order']['number'] }} {{ $transfer['order']['customer'] }}@endif</span>
                        @if ($transfer['note'])<br><span class="note">{{ $transfer['note'] }}</span>@endif
                    </td>
                    <td align="{{ $start }}"><b>{{ P::type($transfer['poultry_type']) }}</b> <span class="big">{{ P::delivery($transfer['poultry_type'], $transfer['quantity'], $kg) }}</span></td>
                    <td align="{{ $end }}">
                        @if ($transfer['status'] === 'done')
                            <span class="good b">{{ __('Done') }}: {{ P::delivery($transfer['poultry_type'], $transfer['moved_quantity'], $kg) }}</span>
                        @else
                            <span class="write">{{ __('Taken') }}: ____________</span>
                        @endif
                    </td>
                </tr>
            @endforeach
        </table>
    @endif

    <div class="sec">2. {{ __('Deliver to customers') }}</div>
    @include('pdf.driver-deliveries', ['deliveries' => $work['deliveries']])

    @include('pdf.driver-vehicle', ['stock' => $work['vehicle_stock']])
@endforeach

@if ($hasWaiting || $trips === [])
    @if ($trips !== [])
        <pagebreak />
    @endif
    @include('pdf.footer', ['name' => 'waiting', 'date' => P::day($date)])
    @include('pdf.heading', ['title' => $hasWaiting ? __('Not given to a driver yet') : __('Driver delivery list')])
    @if (! $hasWaiting)
        <p>{{ __('No trips on this day.') }} ({{ P::day($date) }})</p>
    @endif
    @if ($waiting['pickups'] !== [])
        <div class="sec">{{ __('Collect from vendors') }}</div>
        @include('pdf.driver-pickups', ['pickups' => $waiting['pickups']])
    @endif
    @if ($waiting['deliveries'] !== [])
        <div class="sec">{{ __('Deliver to customers') }}</div>
        @include('pdf.driver-deliveries', ['deliveries' => $waiting['deliveries']])
    @endif
@endif
