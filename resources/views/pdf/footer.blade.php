{{-- On every page: the date of the report, large and pale across the middle and again at the bottom. $about (optional) says whose page it is. --}}
<watermarktext content="{{ $date }}" alpha="0.07" />
@php($rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl')
<htmlpagefooter name="{{ $name }}">
    <table width="100%" style="font-size: 8pt; color: #5a6479;"><tr>
        <td width="30%" align="{{ $rtl ? 'right' : 'left' }}">Abbasi Poultry Supply</td>
        <td width="40%" align="center">@isset($about){{ $about }} · @endisset<b style="color: #0b1530;">{{ $date }}</b></td>
        <td width="30%" align="{{ $rtl ? 'left' : 'right' }}">{PAGENO} / {nbpg}</td>
    </tr></table>
</htmlpagefooter>
<sethtmlpagefooter name="{{ $name }}" value="on" />
