<?php

namespace Tests\Feature;

use App\Enums\PoultryType;
use App\Enums\WebhookEvent;
use App\Jobs\DeliverWebhook;
use App\Models\Customer;
use App\Models\User;
use App\Models\WebhookDelivery;
use App\Models\WebhookEndpoint;
use App\Services\OrderService;
use App\Services\Webhooks\WebhookDispatcher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Outgoing webhooks: real HTTP calls, signed, logged and retried.
 */
class WebhookDeliveryTest extends TestCase
{
    use RefreshDatabase;

    private function endpoint(?array $events = null): WebhookEndpoint
    {
        return WebhookEndpoint::create([
            'name' => 'Mobile backend',
            'url' => 'https://mobile.example.com/hooks',
            'secret' => 'whsec_test',
            'events' => $events,
        ]);
    }

    public function test_business_events_are_posted_signed_to_subscribed_endpoints(): void
    {
        Http::fake(['mobile.example.com/*' => Http::response(['ok' => true])]);
        $this->endpoint();
        $customer = Customer::factory()->create();

        $order = app(OrderService::class)->create($customer, today()->toDateString(), [
            ['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 550],
        ]);
        app(OrderService::class)->deliver($order, amountCollected: 20000);

        Http::assertSent(function (HttpRequest $request) use ($order) {
            $body = $request->body();

            return $request->url() === 'https://mobile.example.com/hooks'
                && $request->header('X-Abbasi-Event')[0] === 'delivery.completed'
                && $request->header('X-Abbasi-Signature')[0] === 'sha256='.hash_hmac('sha256', $body, 'whsec_test')
                && $request['event'] === 'delivery.completed'
                && $request['data']['order']['id'] === $order->id
                && $request['data']['amount_collected'] === 20000;
        });

        $this->assertSame(
            ['order.created', 'payment.collected', 'delivery.completed'],
            WebhookDelivery::orderBy('id')->pluck('event')->all(),
        );
        $this->assertSame(3, WebhookDelivery::where('status', 'delivered')->count());
    }

    public function test_an_endpoint_only_gets_the_events_it_asked_for(): void
    {
        Http::fake(['*' => Http::response('ok')]);
        $this->endpoint([WebhookEvent::PaymentCollected->value]);

        $dispatcher = app(WebhookDispatcher::class);
        $dispatcher->dispatch(WebhookEvent::OrderCreated, ['x' => 1]);
        $dispatcher->dispatch(WebhookEvent::PaymentCollected, ['x' => 2]);

        $this->assertSame(['payment.collected'], WebhookDelivery::pluck('event')->all());
    }

    public function test_inactive_endpoints_are_skipped(): void
    {
        Http::fake();
        $this->endpoint()->update(['is_active' => false]);

        app(WebhookDispatcher::class)->dispatch(WebhookEvent::OrderCreated, []);

        $this->assertSame(0, WebhookDelivery::count());
        Http::assertNothingSent();
    }

    public function test_a_failing_endpoint_is_logged_retried_and_never_breaks_the_action(): void
    {
        $up = false;
        Http::fake(function () use (&$up) {
            return $up ? Http::response('ok') : Http::response('boom', 500);
        });
        $this->endpoint();

        // The order is still created although the endpoint is down.
        $order = app(OrderService::class)->create(Customer::factory()->create(), today()->toDateString(), [
            ['poultry_type' => PoultryType::Breeder, 'quantity' => 10],
        ]);
        $this->assertModelExists($order);

        $delivery = WebhookDelivery::sole();
        $this->assertSame('pending', $delivery->status);
        $this->assertSame(1, $delivery->attempts);
        $this->assertSame(500, $delivery->response_status);

        // Retried until the limit, then marked failed.
        foreach (range(2, DeliverWebhook::MAX_ATTEMPTS) as $attempt) {
            (new DeliverWebhook($delivery->id))->handle();
        }

        $this->assertSame('failed', $delivery->fresh()->status);
        $this->assertSame(DeliverWebhook::MAX_ATTEMPTS, $delivery->fresh()->attempts);

        // The "Try again" button sends it once the endpoint works again.
        $up = true;
        $this->actingAs(User::factory()->create())->post(route('webhooks.retry', $delivery))->assertRedirect();
        $this->assertSame('delivered', $delivery->fresh()->status);
    }

    public function test_the_retry_command_sends_what_is_still_waiting(): void
    {
        $up = false;
        Http::fake(function () use (&$up) {
            return $up ? Http::response('ok') : Http::response('down', 503);
        });
        $this->endpoint();
        app(WebhookDispatcher::class)->dispatch(WebhookEvent::StockReturned, ['quantity' => 5]);
        $this->assertSame('pending', WebhookDelivery::sole()->status);

        $up = true;
        $this->artisan('webhooks:retry')->assertSuccessful();

        $this->assertSame('delivered', WebhookDelivery::sole()->status);
    }

    public function test_the_owner_can_manage_endpoints_and_send_a_test_event(): void
    {
        Http::fake(['*' => Http::response('ok')]);
        $this->actingAs(User::factory()->create());

        $this->post(route('webhooks.store'), ['name' => 'Zapier', 'url' => 'https://hooks.example.com/x', 'events' => ['order.created']])
            ->assertRedirect(route('webhooks.index'));

        $endpoint = WebhookEndpoint::sole();
        $this->assertStringStartsWith('whsec_', $endpoint->secret);
        $this->assertSame(['order.created'], $endpoint->events);

        $this->post(route('webhooks.test', $endpoint))->assertRedirect();
        Http::assertSent(fn (HttpRequest $request) => $request['event'] === 'webhook.test');

        $this->post(route('webhooks.store'), ['name' => 'Bad', 'url' => 'not-a-url'])->assertSessionHasErrors('url');
        $this->delete(route('webhooks.destroy', $endpoint))->assertRedirect();
        $this->assertSame(0, WebhookEndpoint::count());
    }
}
