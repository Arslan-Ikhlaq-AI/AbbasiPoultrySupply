<?php

namespace App\Jobs;

use App\Models\WebhookDelivery;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Throwable;

/**
 * POSTs one event to one endpoint.
 *
 * The body is signed with the endpoint's secret:
 *   X-Abbasi-Signature: sha256=<hmac of the raw body>
 * A failed attempt is retried up to MAX_ATTEMPTS times with a growing delay.
 * The job never throws, so a broken endpoint cannot break the action that
 * caused the event.
 */
class DeliverWebhook implements ShouldQueue
{
    use Queueable;

    public const MAX_ATTEMPTS = 5;

    /** Seconds to wait before attempt 2, 3, 4, 5. */
    private const BACKOFF = [30, 120, 600, 1800];

    public function __construct(public readonly int $deliveryId) {}

    public function handle(): void
    {
        $delivery = WebhookDelivery::query()->with('endpoint')->find($this->deliveryId);

        if (! $delivery || $delivery->status === 'delivered') {
            return;
        }

        $body = (string) json_encode($delivery->payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $status = null;
        $response = null;

        try {
            $result = Http::timeout(10)
                ->withHeaders([
                    'User-Agent' => 'AbbasiPoultry-Webhooks/1.0',
                    'X-Abbasi-Event' => $delivery->event,
                    'X-Abbasi-Delivery' => $delivery->event_id,
                    'X-Abbasi-Signature' => 'sha256='.hash_hmac('sha256', $body, $delivery->endpoint->secret),
                ])
                ->withBody($body, 'application/json')
                ->post($delivery->endpoint->url);

            $status = $result->status();
            $response = $result->body();
        } catch (Throwable $e) {
            $response = $e->getMessage();
        }

        $attempts = $delivery->attempts + 1;
        $ok = $status !== null && $status >= 200 && $status < 300;

        $delivery->update([
            'attempts' => $attempts,
            'response_status' => $status,
            'response_body' => Str::limit((string) $response, 900),
            'status' => $ok ? 'delivered' : ($attempts >= self::MAX_ATTEMPTS ? 'failed' : 'pending'),
            'delivered_at' => $ok ? now() : null,
        ]);

        // On the "sync" queue there is nothing to wait on; `webhooks:retry` picks it up later.
        if (! $ok && $attempts < self::MAX_ATTEMPTS && config('queue.default') !== 'sync') {
            self::dispatch($delivery->id)->delay(self::BACKOFF[$attempts - 1] ?? 1800);
        }
    }
}
