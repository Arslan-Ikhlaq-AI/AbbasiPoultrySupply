<?php

namespace App\Jobs;

use App\Services\WhatsApp\WhatsAppClient;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Replies to a vendor. Dispatched "after response" so Meta gets its 200 OK
 * immediately and a slow or failing reply never blocks the webhook.
 */
class SendWhatsAppReply
{
    use Dispatchable;

    public function __construct(
        public readonly string $to,
        public readonly string $body,
    ) {}

    public function handle(WhatsAppClient $client): void
    {
        try {
            $client->sendText($this->to, $this->body);
        } catch (Throwable $e) {
            Log::warning('WhatsApp reply failed', ['to' => $this->to, 'error' => $e->getMessage()]);
        }
    }
}
