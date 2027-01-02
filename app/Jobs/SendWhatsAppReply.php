<?php

namespace App\Jobs;

use App\Models\WhatsAppMessage;
use App\Services\WhatsApp\WhatsAppClient;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Replies to a vendor or a customer. Dispatched "after response" so Meta gets
 * its 200 OK immediately and a slow or failing reply never blocks the webhook.
 * A reply that went out is marked on the message it answers, which is how the
 * replies of the month are counted (see ReplyAllowance).
 */
class SendWhatsAppReply
{
    use Dispatchable;

    public function __construct(
        public readonly string $to,
        public readonly string $body,
        public readonly ?int $messageId = null,
    ) {}

    public function handle(WhatsAppClient $client): void
    {
        try {
            $client->sendText($this->to, $this->body);

            if ($this->messageId !== null) {
                WhatsAppMessage::query()->whereKey($this->messageId)->update(['replied_at' => now()]);
            }
        } catch (Throwable $e) {
            Log::warning('WhatsApp reply failed', ['to' => $this->to, 'error' => $e->getMessage()]);
        }
    }
}
