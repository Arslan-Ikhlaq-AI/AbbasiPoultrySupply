<?php

namespace App\Http\Controllers;

use App\Enums\WhatsAppMessageStatus;
use App\Models\Customer;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use App\Services\WhatsApp\InboundMessageHandler;
use App\Services\WhatsApp\ReplyAllowance;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppSettings;
use App\Support\PhoneNumber;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/**
 * The WhatsApp page: connection status, the keys from Meta, message log and a
 * "test message" box that runs a message through the same code as the webhook.
 */
class WhatsAppController extends Controller
{
    public function __construct(
        private readonly WhatsAppSettings $settings,
        private readonly WhatsAppClient $client,
    ) {}

    public function index(Request $request, ReplyAllowance $allowance): Response
    {
        $present = fn (WhatsAppMessage $m) => [
            'id' => $m->id,
            'received_at' => $m->received_at->toIso8601String(),
            'from_phone' => $m->from_phone,
            'from_display' => PhoneNumber::display($m->from_phone),
            'contact_name' => $m->contact_name,
            'vendor' => $m->vendor?->only(['id', 'name']),
            'customer' => $m->customer?->only(['id', 'name']),
            'body' => $m->body,
            'source' => $m->source,
            'kind' => $m->kind,
            'status' => $m->status->value,
            'error' => $m->error,
            'resolved' => $m->resolved_at !== null,
            'replied' => $m->replied_at !== null,
            'rate' => $m->dailyRate ? [
                'rate' => (float) $m->dailyRate->rate,
                'date' => $m->dailyRate->rate_date,
                'quantity' => $m->dailyRate->quantity,
                'poultry_type' => $m->dailyRate->poultry_type->value,
            ] : null,
            'order' => $m->order ? [
                'id' => $m->order->id,
                'number' => $m->order->number(),
                'delivery_date' => $m->order->delivery_date,
                'status' => $m->order->status->value,
            ] : null,
        ];

        $with = ['vendor:id,name', 'customer:id,name', 'dailyRate', 'order'];

        $messages = WhatsAppMessage::query()
            ->with($with)
            ->latest('received_at')
            ->latest('id')
            ->limit(50)
            ->get()
            ->map($present);

        // Messages a person has to look at: unreadable rates/orders, and voice
        // notes or photos from people we know.
        $review = WhatsAppMessage::query()
            ->with($with)
            ->whereNull('resolved_at')
            ->where(fn ($q) => $q
                ->where('status', WhatsAppMessageStatus::NeedsReview)
                ->orWhere(fn ($q) => $q
                    ->where('status', WhatsAppMessageStatus::Unsupported)
                    ->where(fn ($q) => $q->whereNotNull('vendor_id')->orWhereNotNull('customer_id'))))
            ->latest('received_at')
            ->limit(30)
            ->get()
            ->map($present);

        $webhook = $this->webhook();
        $check = $this->settings->lastCheck();

        return Inertia::render('whatsapp/index', [
            'webhook' => $webhook,
            'connection' => [
                'verify_token' => $this->settings->ensureVerifyToken(),
                'signature_check' => $this->settings->has(WhatsAppSettings::APP_SECRET),
                'replies' => $this->client->isConfigured(),
                // Replies are free up to a number each month; the app stops before it.
                'replies_sent' => $allowance->sentThisMonth(),
                'reply_limit' => $allowance->limit(),
                'free_replies' => ReplyAllowance::FREE_PER_MONTH,
                // Only the owner may enter the keys. The secret ones never leave the server.
                'can_manage' => (bool) $request->user()?->isAdmin(),
                'phone_number_id' => $this->settings->phoneNumberId(),
                'has_access_token' => $this->settings->has(WhatsAppSettings::ACCESS_TOKEN),
                'check' => $check === null ? null : [
                    'ok' => (bool) $check['ok'],
                    'checked_at' => $check['checked_at'],
                    'number' => $check['number'] ?? null,
                    'name' => $check['name'] ?? null,
                    'sends_to' => $check['sends_to'] ?? null,
                    // Is this site the one Meta sends the number's messages to?
                    'here' => ($check['sends_to'] ?? null) === $webhook['url'],
                    'error' => $check['error'] ?? null,
                ],
            ],
            'messages' => $messages,
            'review' => $review,
            'customers' => Customer::query()->active()->byRoute()->get()->map(fn (Customer $c) => [
                'id' => $c->id,
                'name' => $c->name,
                'phone' => $c->phone,
            ]),
            'vendors' => Vendor::query()->active()->orderBy('name')->get()->map(fn (Vendor $v) => [
                'id' => $v->id,
                'name' => $v->name,
                'phone' => $v->phone,
            ]),
        ]);
    }

    /**
     * The callback URL to give Meta. While developing locally this is the
     * public https address of a running ngrok tunnel (`composer tunnel`).
     *
     * @return array{url: string, via: 'ngrok'|'local'|'public'}
     */
    private function webhook(): array
    {
        $path = '/webhooks/whatsapp';

        if (app()->isLocal()) {
            try {
                $port = (string) request()->getPort();
                $tunnels = Http::timeout(1)->get('http://127.0.0.1:4040/api/tunnels')->json('tunnels', []);
                $tunnel = collect(is_array($tunnels) ? $tunnels : [])
                    ->first(fn ($t) => str_starts_with((string) ($t['public_url'] ?? ''), 'https://')
                        && str_ends_with((string) ($t['config']['addr'] ?? ''), ':'.$port));

                if ($tunnel) {
                    return ['url' => rtrim($tunnel['public_url'], '/').$path, 'via' => 'ngrok'];
                }
            } catch (Throwable) {
                // ngrok is not running.
            }
        }

        $url = url($path);
        $host = (string) parse_url($url, PHP_URL_HOST);
        $local = in_array($host, ['localhost', '127.0.0.1', '::1'], true) || str_ends_with($host, '.test');

        return ['url' => $url, 'via' => $local ? 'local' : 'public'];
    }

    /**
     * Save the keys copied from Meta, then ask Meta whether they work.
     * A field left empty keeps the value that is already saved.
     */
    public function connect(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'phone_number_id' => ['nullable', 'string', 'regex:/^\d{5,30}$/'],
            'access_token' => ['nullable', 'string', 'max:1000'],
            'app_secret' => ['nullable', 'string', 'max:200'],
        ], [
            'phone_number_id.regex' => __('The phone number ID is a long number from Meta, not the phone number itself.'),
        ]);

        $this->settings->save(array_filter([
            WhatsAppSettings::PHONE_NUMBER_ID => $data['phone_number_id'] ?? null,
            WhatsAppSettings::ACCESS_TOKEN => $data['access_token'] ?? null,
            WhatsAppSettings::APP_SECRET => $data['app_secret'] ?? null,
        ], fn (?string $value) => filled($value)));

        $this->checkAndToast(__('Keys saved.'));

        return to_route('whatsapp.index');
    }

    /** Ask Meta again whether the saved keys work, and where it sends our messages. */
    public function check(): RedirectResponse
    {
        $this->checkAndToast();

        return to_route('whatsapp.index');
    }

    /**
     * Tell Meta to send this number's messages to this site. Needed when one
     * Meta app has two numbers for two sites (a test number for the dev site).
     */
    public function receiveHere(): RedirectResponse
    {
        $webhook = $this->webhook();

        if (! $this->client->isConfigured()) {
            $this->toast(__('Save the phone number ID and the access token first.'), 'warning');
        } elseif ($webhook['via'] === 'local') {
            $this->toast(__('Meta cannot reach this address. Use the live site or a tunnel.'), 'warning');
        } else {
            try {
                $this->client->sendMessagesTo($webhook['url'], $this->settings->ensureVerifyToken());
                $this->checkAndToast();
            } catch (RequestException $e) {
                $this->toast(__('Meta said: :error', ['error' => WhatsAppClient::errorMessage($e)]), 'error');
            } catch (ConnectionException) {
                $this->toast(__('Could not reach Meta. Please try again.'), 'error');
            }
        }

        return to_route('whatsapp.index');
    }

    /** Forget the keys saved on this page (values in .env, if any, stay). */
    public function disconnect(): RedirectResponse
    {
        $this->settings->save([
            WhatsAppSettings::PHONE_NUMBER_ID => null,
            WhatsAppSettings::ACCESS_TOKEN => null,
            WhatsAppSettings::APP_SECRET => null,
        ]);
        $this->settings->rememberCheck(null);

        $this->toast(__('Keys removed. WhatsApp is disconnected from this site.'));

        return to_route('whatsapp.index');
    }

    /**
     * Ask Meta about our number, keep the answer for the page and tell the person.
     */
    private function checkAndToast(?string $prefix = null): void
    {
        $say = fn (string $text) => trim($prefix.' '.$text);

        if (! $this->client->isConfigured()) {
            $this->settings->rememberCheck(null);
            $this->toast($say(__('Add the phone number ID and the access token to finish connecting.')), 'warning');

            return;
        }

        try {
            $check = ['ok' => true] + $this->client->number();
        } catch (RequestException $e) {
            $check = ['ok' => false, 'error' => WhatsAppClient::errorMessage($e)];
        } catch (ConnectionException) {
            $check = ['ok' => false, 'error' => __('Could not reach Meta. Please try again.')];
        }

        $this->settings->rememberCheck($check + ['checked_at' => now()->toIso8601String()]);

        if (! $check['ok']) {
            $this->toast($say(__('Meta said: :error', ['error' => $check['error']])), 'error');
        } elseif ($check['sends_to'] === $this->webhook()['url']) {
            $this->toast($say(__('Connected to :number. Messages come to this site.', ['number' => $check['number']])));
        } else {
            $this->toast($say(__('Connected to :number, but its messages do not come to this site yet.', ['number' => $check['number']])), 'warning');
        }
    }

    /**
     * Process a message exactly as if it had arrived through the webhook
     * (without replying on WhatsApp).
     */
    public function test(Request $request, InboundMessageHandler $handler): RedirectResponse
    {
        $data = $request->validate([
            'phone' => ['required', 'string', 'max:30'],
            'message' => ['required', 'string', 'max:1000'],
        ]);

        $log = $handler->handle(from: $data['phone'], body: $data['message'], source: 'test');

        match ($log->status) {
            WhatsAppMessageStatus::Saved => $this->toast(__('Rate saved from the test message.')),
            WhatsAppMessageStatus::OrderCreated => $this->toast(__('Order created from the test message.')),
            default => $this->toast(__('Not saved: :error', ['error' => $log->error]), 'warning'),
        };

        return to_route('whatsapp.index');
    }

    /** A person has dealt with a message that needed checking. */
    public function resolve(WhatsAppMessage $message): RedirectResponse
    {
        $message->update(['resolved_at' => now()]);

        $this->toast(__('Message marked as done.'));

        return to_route('whatsapp.index');
    }
}
