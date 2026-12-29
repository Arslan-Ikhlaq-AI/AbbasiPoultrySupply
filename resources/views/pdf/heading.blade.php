{{-- The top of a report: the logo and name, the title on the other side, an orange line. --}}
@php($rtl = \App\Http\Middleware\SetLocale::direction() === 'rtl')
<table width="100%"><tr>
    <td width="13mm" style="vertical-align: middle;"><img src="{{ resource_path('views/pdf/logo.svg') }}" style="height: 11mm;"></td>
    <td class="brand" align="{{ $rtl ? 'right' : 'left' }}" style="vertical-align: middle;">Abbasi Poultry Supply</td>
    <td class="title" align="{{ $rtl ? 'left' : 'right' }}" style="vertical-align: middle;">{{ $title }}</td>
</tr></table>
<div class="rule"></div>
