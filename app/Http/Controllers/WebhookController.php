<?php

namespace App\Http\Controllers;

use App\Enums\WebhookEvent;
use App\Http\Requests\WebhookEndpointRequest;
use App\Jobs\DeliverWebhook;
use App\Models\WebhookDelivery;
use App\Models\WebhookEndpoint;
use App\Services\Webhooks\WebhookDispatcher;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Outgoing webhooks: the addresses that are told when something happens
 * (owner only), with a log of every attempt.
 */
class WebhookController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('webhooks/index', [
            'endpoints' => WebhookEndpoint::query()->withCount('deliveries')->orderBy('name')->get()
                ->map(fn (WebhookEndpoint $endpoint) => [
                    'id' => $endpoint->id,
                    'name' => $endpoint->name,
                    'url' => $endpoint->url,
                    'secret' => $endpoint->secret,
                    'events' => $endpoint->events ?? [],
                    'is_active' => $endpoint->is_active,
                    'deliveries_count' => $endpoint->deliveries_count,
                ]),
            'deliveries' => WebhookDelivery::query()->with('endpoint:id,name')->latest('id')->limit(50)->get()
                ->map(fn (WebhookDelivery $delivery) => [
                    'id' => $delivery->id,
                    'endpoint' => $delivery->endpoint->name,
                    'event' => $delivery->event,
                    'status' => $delivery->status,
                    'attempts' => $delivery->attempts,
                    'response_status' => $delivery->response_status,
                    'response_body' => $delivery->response_body,
                    'created_at' => $delivery->created_at?->toIso8601String(),
                ]),
            'events' => collect(WebhookEvent::cases())
                ->reject(fn (WebhookEvent $event) => $event === WebhookEvent::Test)
                ->map(fn (WebhookEvent $event) => ['value' => $event->value, 'label' => $event->label()])
                ->values(),
        ]);
    }

    public function store(WebhookEndpointRequest $request): RedirectResponse
    {
        $endpoint = WebhookEndpoint::create([...$request->validated(), 'secret' => 'whsec_'.Str::random(40)]);

        $this->toast(__(':name added.', ['name' => $endpoint->name]));

        return to_route('webhooks.index');
    }

    public function update(WebhookEndpointRequest $request, WebhookEndpoint $webhook): RedirectResponse
    {
        // Nothing ticked means "every event", so an empty list must clear the old one.
        $webhook->update([...$request->validated(), 'events' => $request->validated('events') ?: null]);

        $this->toast(__(':name updated.', ['name' => $webhook->name]));

        return to_route('webhooks.index');
    }

    public function destroy(WebhookEndpoint $webhook): RedirectResponse
    {
        $webhook->delete();

        $this->toast(__(':name deleted.', ['name' => $webhook->name]));

        return to_route('webhooks.index');
    }

    /** Send a harmless test event to one endpoint. */
    public function test(WebhookEndpoint $webhook, WebhookDispatcher $dispatcher): RedirectResponse
    {
        $dispatcher->dispatch(WebhookEvent::Test, ['message' => 'Test event from '.config('app.name')], $webhook);

        $this->toast(__('Test event sent. Check the log below for the result.'), 'info');

        return to_route('webhooks.index');
    }

    public function retry(WebhookDelivery $delivery): RedirectResponse
    {
        $delivery->update(['status' => 'pending', 'attempts' => 0]);
        DeliverWebhook::dispatch($delivery->id);

        $this->toast(__('Trying again.'), 'info');

        return to_route('webhooks.index');
    }
}
