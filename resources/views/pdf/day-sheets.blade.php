{{-- The day sheet as a PDF (mPDF): one day per page. The same sheet on the screen is components/reports/day-sheet.tsx. --}}
<style>
    @include('pdf.theme-css')
    @include('pdf.day-sheet-css')
</style>

@foreach ($sheets as $sheet)
    @if (! $loop->first)
        <pagebreak />
    @endif

    @php($day = \Illuminate\Support\Carbon::parse($sheet['date'])->format('d-m-Y'))
    @include('pdf.footer', ['name' => 'foot'.$loop->iteration, 'date' => $day])
    @include('pdf.heading', ['title' => __('Day by day summary')])

    @include('pdf.day-sheet')
@endforeach
