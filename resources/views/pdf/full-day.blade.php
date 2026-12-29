{{-- Payments and summary as a PDF (mPDF): the day sheet on top, the payments of the same day below. Every day starts on a new page. The same report on the screen is pages/reports/full-day.tsx. --}}
<style>
    @include('pdf.theme-css')
    @include('pdf.day-sheet-css')
    @include('pdf.payments-sheet-css')
</style>

@foreach ($days as $one)
    @if (! $loop->first)
        <pagebreak />
    @endif

    @include('pdf.footer', ['name' => 'foot'.$loop->iteration, 'date' => \Illuminate\Support\Carbon::parse($one['date'])->format('d-m-Y')])
    @include('pdf.heading', ['title' => __('Payments and summary')])
    @include('pdf.day-sheet', ['sheet' => $one['sheet']])
    <div style="height: 8mm;"></div>
    @include('pdf.payments-sheet', ['date' => $one['date'], 'report' => $one['report'], 'band' => __('Payments')])
@endforeach
