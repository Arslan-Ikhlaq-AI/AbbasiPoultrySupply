<?php

namespace Tests\Feature\Purchasing;

use App\Enums\UserRole;
use App\Enums\WhatsAppMessageStatus;
use App\Jobs\SendWhatsAppReply;
use App\Models\AppSetting;
use App\Models\User;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use App\Services\WhatsApp\ReplyAllowance;
use App\Services\WhatsApp\WhatsAppSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/**
 * The keys from Meta are entered on the WhatsApp page (not in .env), checked
 * with Meta, and used by the webhook and the replies.
 */
class WhatsAppConnectionTest extends TestCase
{
    use RefreshDatabase;

    /** The site as Meta reaches it; the test host "localhost" counts as not reachable. */
    private const SITE = 'https://poultry.example.com';

    private const CALLBACK = self::SITE.'/webhooks/whatsapp';

    protected function setUp(): void
    {
        parent::setUp();

        // No test may really call Meta.
        Http::preventStrayRequests();

        config([
            'services.whatsapp.verify_token' => null,
            'services.whatsapp.app_secret' => null,
            'services.whatsapp.access_token' => null,
            'services.whatsapp.phone_number_id' => null,
            'services.whatsapp.graph_version' => 'v23.0',
        ]);
    }

    private function settings(): WhatsAppSettings
    {
        return app(WhatsAppSettings::class);
    }

    /** Meta's answer about our number. */
    private function fakeNumber(?string $sendsTo = self::CALLBACK): void
    {
        Http::fake(['graph.facebook.com/v23.0/1234567890*' => Http::response([
            'display_phone_number' => '+92 300 1112223',
            'verified_name' => 'Abbasi Poultry',
            'webhook_configuration' => array_filter(['application' => $sendsTo]),
            'id' => '1234567890',
        ])]);
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(string $from, string $text, string $phoneNumberId): array
    {
        return [
            'object' => 'whatsapp_business_account',
            'entry' => [[
                'id' => 'WABA_ID',
                'changes' => [[
                    'field' => 'messages',
                    'value' => [
                        'messaging_product' => 'whatsapp',
                        'metadata' => ['display_phone_number' => '923001112223', 'phone_number_id' => $phoneNumberId],
                        'contacts' => [['profile' => ['name' => 'Farm Owner'], 'wa_id' => $from]],
                        'messages' => [[
                            'from' => $from,
                            'id' => 'wamid.'.$phoneNumberId,
                            'timestamp' => (string) now()->timestamp,
                            'type' => 'text',
                            'text' => ['body' => $text],
                        ]],
                    ],
                ]],
            ]],
        ];
    }

    public function test_the_page_makes_a_verify_token_when_there_is_none(): void
    {
        $this->actingAs(User::factory()->create());

        $token = null;

        $this->get(route('whatsapp.index'))->assertInertia(function (AssertableInertia $page) use (&$token) {
            $token = $page->toArray()['props']['connection']['verify_token'];

            return $page
                ->where('connection.replies', false)
                ->where('connection.signature_check', false)
                ->where('connection.can_manage', true)
                ->where('connection.check', null);
        });

        $this->assertSame(40, strlen((string) $token));

        // The same token the next time, and Meta can verify the webhook with it.
        $this->get(route('whatsapp.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('connection.verify_token', $token));
        $this->get('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token='.$token.'&hub.challenge=777')
            ->assertOk()
            ->assertSeeText('777');
    }

    public function test_the_owner_saves_the_keys_and_meta_confirms_the_number(): void
    {
        $this->fakeNumber();
        $this->actingAs(User::factory()->create());

        $this->post(self::SITE.'/whatsapp/connection', [
            'phone_number_id' => '1234567890',
            'access_token' => 'EAAG-secret-token',
            'app_secret' => 'app-secret',
        ])->assertRedirect()->assertSessionHasNoErrors();

        Http::assertSent(fn (HttpRequest $request) => str_starts_with($request->url(), 'https://graph.facebook.com/v23.0/1234567890?')
            && $request->hasHeader('Authorization', 'Bearer EAAG-secret-token'));

        // Stored encrypted, never as typed.
        $stored = AppSetting::query()->findOrFail('whatsapp.access_token')->value;
        $this->assertStringNotContainsString('EAAG-secret-token', (string) $stored);
        $this->assertSame('EAAG-secret-token', $this->settings()->accessToken());

        $this->get(self::SITE.'/whatsapp')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('connection.replies', true)
            ->where('connection.signature_check', true)
            ->where('connection.phone_number_id', '1234567890')
            ->where('connection.has_access_token', true)
            ->where('connection.check.ok', true)
            ->where('connection.check.number', '+92 300 1112223')
            ->where('connection.check.name', 'Abbasi Poultry')
            ->where('connection.check.here', true)
            ->missing('connection.access_token')
            ->missing('connection.app_secret'));
    }

    public function test_a_field_left_empty_keeps_the_saved_value(): void
    {
        $this->fakeNumber();
        $this->actingAs(User::factory()->create());
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'old-token', 'app_secret' => 'old-secret']);

        $this->post(route('whatsapp.connect'), ['phone_number_id' => '1234567890', 'access_token' => '', 'app_secret' => 'new-secret'])
            ->assertSessionHasNoErrors();

        $this->assertSame('old-token', $this->settings()->accessToken());
        $this->assertSame('new-secret', $this->settings()->appSecret());
    }

    public function test_a_phone_number_is_not_accepted_as_the_phone_number_id(): void
    {
        $this->actingAs(User::factory()->create());

        $this->post(route('whatsapp.connect'), ['phone_number_id' => '+92 300 1112223'])
            ->assertSessionHasErrors('phone_number_id');
    }

    public function test_what_meta_says_is_shown_when_the_keys_are_wrong(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['error' => ['message' => 'Invalid OAuth access token.', 'code' => 190]], 401)]);
        $this->actingAs(User::factory()->create());

        $this->post(route('whatsapp.connect'), ['phone_number_id' => '1234567890', 'access_token' => 'wrong']);

        $this->get(route('whatsapp.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('connection.check.ok', false)
            ->where('connection.check.error', 'Invalid OAuth access token.'));
    }

    public function test_only_the_owner_may_change_the_keys(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Manager)->create());

        $this->get(route('whatsapp.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('connection.can_manage', false));

        $this->post(route('whatsapp.connect'), ['phone_number_id' => '1234567890', 'access_token' => 'x'])->assertForbidden();
        $this->post(route('whatsapp.check'))->assertForbidden();
        $this->post(route('whatsapp.receive-here'))->assertForbidden();
        $this->post(route('whatsapp.disconnect'))->assertForbidden();

        $this->assertDatabaseMissing('app_settings', ['key' => 'whatsapp.access_token']);
    }

    public function test_the_number_can_be_told_to_send_its_messages_to_this_site(): void
    {
        $this->fakeNumber(sendsTo: 'https://other.example.com/webhooks/whatsapp');
        $this->actingAs(User::factory()->create());
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'token', 'verify_token' => 'my-verify-token']);

        $this->post(self::SITE.'/whatsapp/connection/receive-here')->assertRedirect();

        Http::assertSent(fn (HttpRequest $request) => $request->method() === 'POST'
            && $request->url() === 'https://graph.facebook.com/v23.0/1234567890'
            && $request['webhook_configuration'] === [
                'override_callback_uri' => self::CALLBACK,
                'verify_token' => 'my-verify-token',
            ]);
    }

    public function test_the_webhook_checks_the_signature_with_the_saved_app_secret(): void
    {
        $this->settings()->save(['app_secret' => 'saved-secret']);
        Vendor::factory()->create(['phone' => '923001234567']);
        $body = (string) json_encode($this->payload('923001234567', 'RATE 520', '1234567890'));

        $post = fn (string $signature) => $this->call('POST', '/webhooks/whatsapp', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => $signature,
        ], $body);

        $post('sha256=invalid')->assertUnauthorized();
        $this->assertDatabaseCount('daily_rates', 0);

        $post('sha256='.hash_hmac('sha256', $body, 'saved-secret'))->assertOk();
        $this->assertDatabaseCount('daily_rates', 1);
    }

    public function test_messages_written_to_another_number_are_left_alone(): void
    {
        $this->settings()->save(['phone_number_id' => '1234567890']);
        Vendor::factory()->create(['phone' => '923001234567']);

        // The test number of the same Meta app: not ours.
        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520', '9999999999'))->assertOk();
        $this->assertDatabaseCount('whatsapp_messages', 0);
        $this->assertDatabaseCount('daily_rates', 0);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520', '1234567890'))->assertOk();
        $this->assertDatabaseCount('daily_rates', 1);
    }

    public function test_people_who_hide_their_number_are_never_saved_as_a_customer(): void
    {
        Http::fake();
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'token']);

        foreach (['A', 'B'] as $who) {
            $payload = $this->payload('x', 'ORDER BROILER 5 MAUND', '1234567890');
            $value = &$payload['entry'][0]['changes'][0]['value'];
            $value['contacts'] = [['profile' => ['name' => "Person {$who}", 'username' => '@p'], 'user_id' => "PK.{$who}"]];
            unset($value['messages'][0]['from']);
            $value['messages'][0]['from_user_id'] = "PK.{$who}";
            $value['messages'][0]['id'] = "wamid.{$who}";
            unset($value);

            $this->postJson('/webhooks/whatsapp', $payload)->assertOk();
        }

        $this->assertDatabaseCount('customers', 0);
        $this->assertDatabaseCount('orders', 0);
        $this->assertSame(['Person A', 'Person B'], WhatsAppMessage::query()->orderBy('id')->pluck('contact_name')->all());
        $this->assertSame(2, WhatsAppMessage::query()->where('status', WhatsAppMessageStatus::NeedsReview)->count());
        Http::assertNothingSent();
    }

    public function test_replies_are_sent_with_the_saved_keys(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.R']]])]);
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'saved-token']);

        SendWhatsAppReply::dispatchSync('923001234567', 'Rate saved');

        Http::assertSent(fn (HttpRequest $request) => $request->url() === 'https://graph.facebook.com/v23.0/1234567890/messages'
            && $request->hasHeader('Authorization', 'Bearer saved-token')
            && $request['to'] === '923001234567');
    }

    public function test_a_reply_that_went_out_is_marked_and_counted(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.R']]])]);
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'token']);
        Vendor::factory()->create(['phone' => '923001234567']);

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520', '1234567890'))->assertOk();

        $this->assertNotNull(WhatsAppMessage::sole()->replied_at);
        $this->assertSame(1, app(ReplyAllowance::class)->sentThisMonth());

        $this->actingAs(User::factory()->create())
            ->get(route('whatsapp.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('connection.replies_sent', 1)
                ->where('connection.reply_limit', 900)
                ->where('connection.free_replies', 1000)
                ->where('messages.0.replied', true));
    }

    public function test_replies_stop_before_the_free_replies_of_the_month_run_out(): void
    {
        $this->travelTo(Carbon::parse('2027-01-15 10:00', config('app.timezone')));
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.R']]])]);
        config(['services.whatsapp.monthly_reply_limit' => 2]);
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'token']);
        Vendor::factory()->create(['phone' => '923001234567']);

        $replied = fn (Carbon $at) => WhatsAppMessage::create([
            'from_phone' => '923001234567',
            'body' => 'RATE 500',
            'source' => 'webhook',
            'status' => WhatsAppMessageStatus::Saved,
            'received_at' => $at,
            'replied_at' => $at,
        ]);

        // One reply this month and two last month: still room for one more.
        $replied(Carbon::now()->subDay());
        $replied(Carbon::now()->subMonth());
        $replied(Carbon::now()->subMonth());
        $this->assertTrue(app(ReplyAllowance::class)->hasRoom());

        // The second reply of the month uses up the allowance.
        $replied(Carbon::now()->subHour());
        $this->assertFalse(app(ReplyAllowance::class)->hasRoom());

        $this->postJson('/webhooks/whatsapp', $this->payload('923001234567', 'RATE 520', '1234567890'))->assertOk();

        // The rate is saved as always; only the reply is skipped.
        $this->assertDatabaseCount('daily_rates', 1);
        $this->assertNull(WhatsAppMessage::query()->latest('id')->firstOrFail()->replied_at);
        Http::assertNothingSent();
    }

    public function test_the_reply_limit_can_never_be_set_above_the_free_replies(): void
    {
        config(['services.whatsapp.monthly_reply_limit' => 5000]);

        $this->assertSame(ReplyAllowance::FREE_PER_MONTH, app(ReplyAllowance::class)->limit());
    }

    public function test_the_saved_keys_can_be_removed(): void
    {
        $this->actingAs(User::factory()->create());
        $this->settings()->save(['phone_number_id' => '1234567890', 'access_token' => 'token', 'app_secret' => 'secret']);

        $this->post(route('whatsapp.disconnect'))->assertRedirect();

        $this->get(route('whatsapp.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('connection.replies', false)
            ->where('connection.signature_check', false)
            ->where('connection.phone_number_id', ''));
    }
}
