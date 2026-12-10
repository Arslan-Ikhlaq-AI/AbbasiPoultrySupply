<?php

namespace App\Console\Commands;

use App\Jobs\DeliverWebhook;
use App\Models\WebhookDelivery;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Safety net for webhook deliveries that are still waiting (for example
 * when no queue worker was running). Scheduled every five minutes.
 */
#[Signature('webhooks:retry')]
#[Description('Send webhook deliveries that are still waiting')]
class RetryWebhooks extends Command
{
    public function handle(): int
    {
        $waiting = WebhookDelivery::query()
            ->where('status', 'pending')
            ->where('attempts', '<', DeliverWebhook::MAX_ATTEMPTS)
            ->where('created_at', '>=', now()->subDays(2))
            ->orderBy('id')
            ->limit(200)
            ->pluck('id');

        foreach ($waiting as $id) {
            (new DeliverWebhook($id))->handle();
        }

        $this->info("Tried {$waiting->count()} waiting webhook(s).");

        return self::SUCCESS;
    }
}
