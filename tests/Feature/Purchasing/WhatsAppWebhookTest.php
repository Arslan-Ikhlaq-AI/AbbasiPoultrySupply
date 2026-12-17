<?php

namespace Tests\Feature\Purchasing;

use App\Enums\RateSource;
use App\Enums\WhatsAppMessageStatus;
use App\Jobs\SendWhatsAppReply;
use App\Models\DailyRate;
use App\Models\User;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppWebhookTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.whatsapp.verify_token' => 'secret-verify-token',
            'services.whatsapp.app_secret' => null,
            'services.whatsapp.access_token' => null,
            'services.whatsapp.phone_number_id' => null,
        ]);
    }

    /**
     * A message payload shaped like the one Meta's Cloud API sends.
     *
     * @return array<string, mixed>
     */
    private function payload(string $from, ?string $text, string $id = 'wamid.TEST1', string $type = 'text', ?int $timestamp = null): array
    {
        $message = ['from' => $from, 'id' => $id, 'timestamp' => (string) ($timestamp ?? now()->timestamp), 'type' => $type];

        if ($type === 'text') {
            $message['text'] = ['body' => $text];
        }

        return [
            'object' => 'whatsapp_business_account',
            'entry' => [[
                'id' => 'WABA_ID',
                'changes' => [[
                    'field' => 'messages',
                    'value' => [
                        'messaging_product' => 'whatsapp',
                        'metadata' => ['display_phone_number' => '15550000000', 'phone_number_id' => 'PNID'],
                        'contacts' => [['profile' => ['name' => 'Farm Owner'], 'wa_id' => $from]],
                        'messages' => [$message],
                    ],
                ]],
            ]],
        ];
    }

    public function test_meta_can_verify_the_webhook_with_the_right_token(): void
    {
        $this->get('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=secret-verify-token&hub.challenge=12345')
            ->assertOk()
            ->assertSeeText('12345');
    }

    public function test_verification_fails_with_a_wrong_or_missing_token(): void
    {
        $this->get('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1')->assertForbidden();

        config(['services.whatsapp.verify_token' => '']);
        $this->get('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=&hub.challenge=1')->assertForbidden();
    }

    public function test_a_registered_vendor_message_saves_todays_rate(): void
    {
        $vendor = Vendor::factory()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 518.50 QTY 1,200'))
            ->assertOk();

        $rate = DailyRate::sole();
        $this->assertSame($vendor->id, $rate->vendor_id);
        $this->assertSame(today()->toDateString(), $rate->rate_date);
        $this->assertSame('518.5000', $rate->rate);
        $this->assertSame(1200, $rate->quantity);
        $this->assertSame(RateSource::WhatsApp, $rate->source);

        $log = WhatsAppMessage::sole();
        $this->assertSame(WhatsAppMessageStatus::Saved, $log->status);
        $this->assertSame($rate->id, $log->daily_rate_id);
        $this->assertSame('Farm Owner', $log->contact_name);
    }

    public function test_the_rate_date_comes_from_when_the_message_was_sent(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);
        $sentAt = Carbon::parse('2026-11-28 23:50', config('app.timezone'));
        $this->travelTo($sentAt->copy()->addMinutes(20)); // delivered after midnight

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520', timestamp: $sentAt->timestamp));

        $this->assertSame('2026-11-28', DailyRate::sole()->rate_date);
    }

    public function test_a_later_message_on_the_same_day_replaces_the_rate(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 530', 'wamid.A'));
        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'rate 524', 'wamid.B'));

        $this->assertSame('524.0000', DailyRate::sole()->rate);
        $this->assertSame(2, WhatsAppMessage::count());
    }

    public function test_unknown_numbers_are_logged_but_not_saved(): void
    {
        $this->postJson('/webhooks/whatsapp', $this->payload('923009999999', 'RATE 500'))->assertOk();

        $this->assertDatabaseCount('daily_rates', 0);
        $this->assertSame(WhatsAppMessageStatus::UnknownVendor, WhatsAppMessage::sole()->status);
    }

    public function test_inactive_vendors_are_not_saved(): void
    {
        Vendor::factory()->inactive()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 500'));

        $this->assertDatabaseCount('daily_rates', 0);
        $this->assertSame(WhatsAppMessageStatus::InactiveVendor, WhatsAppMessage::sole()->status);
    }

    public function test_messages_in_the_wrong_format_are_logged_with_the_reason(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'Hello, what is your order today?'));

        $log = WhatsAppMessage::sole();
        $this->assertSame(WhatsAppMessageStatus::InvalidFormat, $log->status);
        $this->assertStringContainsString('RATE 520', (string) $log->error);
        $this->assertDatabaseCount('daily_rates', 0);
    }

    public function test_non_text_messages_are_marked_unsupported(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', null, type: 'image'));

        $this->assertSame(WhatsAppMessageStatus::Unsupported, WhatsAppMessage::sole()->status);
    }

    public function test_a_redelivered_message_is_only_processed_once(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);
        $payload = $this->payload('923001234567', 'RATE 520', 'wamid.SAME');

        $this->postJson('/webhooks/whatsapp', $payload)->assertOk();
        $this->postJson('/webhooks/whatsapp', $payload)->assertOk();

        $this->assertSame(1, WhatsAppMessage::count());
        $this->assertSame(1, DailyRate::count());
    }

    public function test_delivery_status_callbacks_are_ignored(): void
    {
        $this->postJson('/webhooks/whatsapp', [
            'object' => 'whatsapp_business_account',
            'entry' => [['changes' => [['field' => 'messages', 'value' => [
                'statuses' => [['id' => 'wamid.X', 'status' => 'delivered', 'recipient_id' => '923001234567']],
            ]]]]],
        ])->assertOk();

        $this->assertDatabaseCount('whatsapp_messages', 0);
    }

    public function test_requests_with_a_bad_signature_are_rejected_when_the_app_secret_is_set(): void
    {
        config(['services.whatsapp.app_secret' => 'app-secret']);
        Vendor::factory()->create(['phone' => '923001234567']);
        $body = json_encode($this->payload('923001234567', 'RATE 520'));

        $this->call('POST', '/webhooks/whatsapp', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=invalid',
        ], $body)->assertUnauthorized();

        $this->assertDatabaseCount('daily_rates', 0);

        $this->call('POST', '/webhooks/whatsapp', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256='.hash_hmac('sha256', $body, 'app-secret'),
        ], $body)->assertOk();

        $this->assertDatabaseCount('daily_rates', 1);
    }

    public function test_a_confirmation_reply_is_sent_when_replies_are_configured(): void
    {
        Bus::fake();
        config(['services.whatsapp.access_token' => 'token', 'services.whatsapp.phone_number_id' => 'PNID']);
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520'));

        Bus::assertDispatchedAfterResponse(
            SendWhatsAppReply::class,
            fn (SendWhatsAppReply $job) => $job->to === '923001234567' && str_contains($job->body, 'Broiler: Rs 20,800/maund'),
        );
    }

    public function test_no_reply_is_sent_without_credentials_or_to_unknown_numbers(): void
    {
        Bus::fake();
        Vendor::factory()->create(['phone' => '923001234567']);
        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520', 'wamid.1'));

        config(['services.whatsapp.access_token' => 'token', 'services.whatsapp.phone_number_id' => 'PNID']);
        $this->postJson('/webhooks/whatsapp', $this->payload('923009999999', 'RATE 520', 'wamid.2'));

        Bus::assertNothingDispatched();
    }

    public function test_the_reply_job_calls_the_cloud_api(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.R']]])]);
        config([
            'services.whatsapp.access_token' => 'token',
            'services.whatsapp.phone_number_id' => 'PNID',
            'services.whatsapp.graph_version' => 'v23.0',
        ]);

        SendWhatsAppReply::dispatchSync('923001234567', 'Rate saved');

        Http::assertSent(fn (HttpRequest $request) => $request->url() === 'https://graph.facebook.com/v23.0/PNID/messages'
            && $request->hasHeader('Authorization', 'Bearer token')
            && $request['to'] === '923001234567'
            && $request['text']['body'] === 'Rate saved');
    }

    public function test_the_test_box_on_the_whatsapp_page_uses_the_same_rules(): void
    {
        Bus::fake();
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->actingAs(User::factory()->create())
            ->post(route('whatsapp.test'), ['phone' => '0300 1234567', 'message' => 'Rate: Rs 512'])
            ->assertRedirect(route('whatsapp.index'));

        $this->assertSame('512.0000', DailyRate::sole()->rate);
        $this->assertSame('test', WhatsAppMessage::sole()->source);
        Bus::assertNothingDispatched();
    }

    public function test_the_page_shows_the_ngrok_address_when_a_tunnel_is_running_locally(): void
    {
        $this->app['env'] = 'local';
        $port = parse_url(url('/'), PHP_URL_PORT) ?: 80;
        Http::fake(['127.0.0.1:4040/api/tunnels' => Http::response(['tunnels' => [
            ['public_url' => 'https://other-project.ngrok-free.app', 'config' => ['addr' => 'http://localhost:3000']],
            ['public_url' => 'https://abbasi.ngrok-free.app', 'config' => ['addr' => "http://localhost:{$port}"]],
        ]])]);

        $this->actingAs(User::factory()->create())
            ->get(route('whatsapp.index'))
            ->assertInertia(fn ($page) => $page
                ->where('webhook.url', 'https://abbasi.ngrok-free.app/webhooks/whatsapp')
                ->where('webhook.via', 'ngrok')
            );
    }

    public function test_the_page_warns_when_the_address_is_only_local(): void
    {
        $this->actingAs(User::factory()->create())
            ->get(route('whatsapp.index'))
            ->assertInertia(fn ($page) => $page->where('webhook.via', 'local'));
    }

    public function test_the_whatsapp_page_shows_the_message_log(): void
    {
        $this->postJson('/webhooks/whatsapp', $this->payload('923009999999', 'RATE 500'));

        $this->actingAs(User::factory()->create())
            ->get(route('whatsapp.index'))
            ->assertInertia(fn ($page) => $page
                ->component('whatsapp/index')
                ->where('connection.verify_token', 'secret-verify-token')
                ->where('connection.signature_check', false)
                ->has('messages', 1)
                ->where('messages.0.status', 'unknown_vendor')
            );
    }
}
