<?php

namespace App\Support;

use App\Http\Middleware\SetLocale;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\File;
use Mpdf\Mpdf;
use Mpdf\Output\Destination;

/** Turns a view into an A4 PDF to download, in the language of the user. */
class PdfDownload
{
    /**
     * @param  view-string  $view
     * @param  array<string, mixed>  $data
     */
    public static function make(string $view, array $data, string $title, string $name, bool $landscape = false): Response
    {
        File::ensureDirectoryExists($temp = storage_path('framework/cache/mpdf'));

        $pdf = new Mpdf([
            'mode' => 'utf-8',
            'format' => $landscape ? 'A4-L' : 'A4',
            'margin_left' => $landscape ? 9 : 14, 'margin_right' => $landscape ? 9 : 14,
            'margin_top' => 13, 'margin_bottom' => 16, 'margin_footer' => 7,
            'default_font' => app()->getLocale() === 'ur' ? 'xbriyaz' : 'freesans',
            // Names written in Urdu get a font that has the letters.
            'autoScriptToLang' => true,
            'autoLangToFont' => true,
            'tempDir' => $temp,
        ]);
        $pdf->showWatermarkText = true; // the date, see pdf/footer.blade.php
        $pdf->SetDirectionality(SetLocale::direction());
        $pdf->SetTitle($title);
        $pdf->WriteHTML(view($view, $data)->render());

        return response($pdf->Output($name, Destination::STRING_RETURN), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$name.'"',
        ]);
    }
}
