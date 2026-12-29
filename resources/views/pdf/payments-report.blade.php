{{-- The payments report as a PDF (mPDF). The same report on the screen is pages/reports/payments.tsx. --}}
@php($day = \Illuminate\Support\Carbon::parse($date)->format('d-m-Y'))
<style>
    @include('pdf.theme-css')
    @include('pdf.payments-sheet-css')
</style>
@include('pdf.footer', ['name' => 'foot', 'date' => $day])
@include('pdf.heading', ['title' => __('Payments')])
<div class="b" style="margin-bottom: 4mm;">{{ __('Date') }}: {{ $day }}</div>

@include('pdf.payments-sheet')
