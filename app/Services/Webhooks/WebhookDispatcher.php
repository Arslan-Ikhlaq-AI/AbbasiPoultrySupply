<?php

namespace App\Services\Webhooks;

use App\Enums\WebhookEvent;
use App\Jobs\DeliverWebhook;
use App\Models\WebhookDelivery;
use App\Models\WebhookEndpoint;
use Illuminate\Support\Str;

/**
 * Tells every subscribed outside system that something happened.
 * Each endpoint gets its own delivery row, so failures can be seen and retried.
 */
class WebhookDispatcher
{
    /**
     * @param  array<string, mixed>  $data
     */
    public function dispatch(WebhookEvent $event, array $data, ?WebhookEndpoint $only = null): void
    {
        $endpoints = $only
            ? collect([$only])
            : WebhookEndpoint::query()->where('is_active', true)->get()
                ->filter(fn (WebhookEndpoint $endpoint) => $endpoint->listensTo($event->value));

        if ($endpoints->isEmpty()) {
            return;
        }

        $eventId = (string) Str::uuid();
        $payload = [
            'id' => $eventId,
            'event' => $event->value,
            'created_at' => now()->toIso8601String(),
            'data' => $data,
        ];

        foreach ($endpoints as $endpoint) {
            $delivery = WebhookDelivery::create([
                'webhook_endpoint_id' => $endpoint->id,
                'event_id' => $eventId,
                'event' => $event->value,
                'payload' => $payload,
            ]);

            DeliverWebhook::dispatch($delivery->id)->afterCommit();
        }
    }
}
