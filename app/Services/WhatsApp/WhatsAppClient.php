<?php

namespace App\Services\WhatsApp;

use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;

/**
 * Sends messages through the WhatsApp Cloud API.
 */
class WhatsAppClient
{
    public function isConfigured(): bool
    {
        return filled(config('services.whatsapp.access_token'))
            && filled(config('services.whatsapp.phone_number_id'));
    }

    /**
     * @throws RequestException
     */
    public function sendText(string $to, string $body): void
    {
        $url = sprintf(
            'https://graph.facebook.com/%s/%s/messages',
            config('services.whatsapp.graph_version'),
            config('services.whatsapp.phone_number_id'),
        );

        Http::withToken((string) config('services.whatsapp.access_token'))
            ->acceptJson()
            ->timeout(10)
            ->post($url, [
                'messaging_product' => 'whatsapp',
                'to' => $to,
                'type' => 'text',
                'text' => ['body' => $body, 'preview_url' => false],
            ])
            ->throw();
    }
}
