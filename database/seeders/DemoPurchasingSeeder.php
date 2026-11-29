<?php

namespace Database\Seeders;

use App\Enums\RateSource;
use App\Models\DailyRate;
use App\Models\Vendor;
use App\Services\WhatsApp\InboundRateMessageHandler;
use Illuminate\Database\Seeder;

/**
 * OPTIONAL demo data for trying out the Vendors / Daily rates / WhatsApp pages.
 * Not run by default. To load it:  php artisan db:seed --class=DemoPurchasingSeeder
 */
class DemoPurchasingSeeder extends Seeder
{
    public function run(InboundRateMessageHandler $whatsapp): void
    {
        $vendors = collect([
            ['Al-Noor Poultry Farm', 'Tariq Mehmood', '923001110001', 'Kasur'],
            ['Green Valley Farms', 'Imran Haider', '923001110002', 'Sheikhupura'],
            ['Chaudhry Broiler House', 'Asif Chaudhry', '923001110003', 'Pattoki'],
            ['Madina Poultry', 'Bilal Khan', '923001110004', 'Okara'],
            ['Sunrise Farms', 'Kashif Ali', '923001110005', 'Raiwind'],
            ['Barkat Poultry', 'Naveed Akhtar', '923001110006', 'Muridke'],
            ['Royal Chicks', 'Shahid Iqbal', '923001110007', 'Chunian'],
        ])->map(fn ($v) => Vendor::updateOrCreate(['phone' => $v[2]], [
            'name' => $v[0], 'contact_person' => $v[1], 'location' => $v[3], 'is_active' => true,
        ]));

        // A week of history (manual entries), slightly different per vendor.
        $base = [516, 509, 524, 521, 530, 512, 527];

        foreach (range(7, 1) as $daysAgo) {
            foreach ($vendors as $i => $vendor) {
                DailyRate::updateOrCreate(
                    ['vendor_id' => $vendor->id, 'rate_date' => today()->subDays($daysAgo)->toDateString()],
                    ['rate' => $base[$i] + (($daysAgo * 3 + $i * 5) % 11) - 5, 'quantity' => 800 + $i * 150, 'source' => RateSource::Manual],
                );
            }
        }

        // Today: a few rates entered after phone calls ...
        foreach ([[0, 514, 1200, 'Confirmed on call'], [2, 526, 900, null], [6, 522, null, null]] as [$i, $rate, $qty, $note]) {
            DailyRate::updateOrCreate(
                ['vendor_id' => $vendors[$i]->id, 'rate_date' => today()->toDateString()],
                ['rate' => $rate, 'quantity' => $qty, 'note' => $note, 'source' => RateSource::Manual],
            );
        }

        // ... and some arriving on WhatsApp, run through the real message handler.
        $messages = [
            ['923001110002', 'RATE 508 QTY 1800', '08:12'],
            ['923001110004', "Assalam o Alaikum\nRate: Rs 518.50", '09:05'],
            ['923009998877', 'rate 499', '09:40'], // not a registered vendor
            ['923001110005', 'Salam, rate shaam ko bataunga', '10:15'], // no number
        ];

        foreach ($messages as $n => [$from, $text, $time]) {
            $whatsapp->handle(
                from: $from,
                body: $text,
                waMessageId: 'demo-'.today()->format('Ymd').'-'.$n,
                sentAt: today()->setTimeFromTimeString($time),
                contactName: null,
            );
        }
    }
}
