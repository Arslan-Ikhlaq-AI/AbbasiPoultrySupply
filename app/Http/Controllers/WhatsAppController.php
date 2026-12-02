<?php

namespace App\Http\Controllers;

use App\Enums\WhatsAppMessageStatus;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use App\Services\WhatsApp\InboundRateMessageHandler;
use App\Services\WhatsApp\WhatsAppClient;
use App\Support\PhoneNumber;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/**
 * The WhatsApp page: connection status, setup details, message log and a
 * "test message" box that runs a message through the same code as the webhook.
 */
class WhatsAppController extends Controller
{
    public function index(WhatsAppClient $client): Response
    {
        $messages = WhatsAppMessage::query()
            ->with(['vendor:id,name', 'dailyRate:id,rate,rate_date,quantity'])
            ->latest('received_at')
            ->latest('id')
            ->limit(50)
            ->get()
            ->map(fn (WhatsAppMessage $m) => [
                'id' => $m->id,
                'received_at' => $m->received_at->toIso8601String(),
                'from_phone' => $m->from_phone,
                'from_display' => PhoneNumber::display($m->from_phone),
                'contact_name' => $m->contact_name,
                'vendor' => $m->vendor?->only(['id', 'name']),
                'body' => $m->body,
                'source' => $m->source,
                'status' => $m->status->value,
                'error' => $m->error,
                'rate' => $m->dailyRate ? [
                    'rate' => (float) $m->dailyRate->rate,
                    'date' => $m->dailyRate->rate_date,
                    'quantity' => $m->dailyRate->quantity,
                ] : null,
            ]);

        return Inertia::render('whatsapp/index', [
            'webhook' => $this->webhook(),
            'connection' => [
                'verify_token' => (string) config('services.whatsapp.verify_token'),
                'signature_check' => filled(config('services.whatsapp.app_secret')),
                'replies' => $client->isConfigured(),
            ],
            'messages' => $messages,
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
                $tunnel = collect(Http::timeout(1)->get('http://127.0.0.1:4040/api/tunnels')->json('tunnels', []))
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
     * Process a message exactly as if it had arrived through the webhook
     * (without replying on WhatsApp).
     */
    public function test(Request $request, InboundRateMessageHandler $handler): RedirectResponse
    {
        $data = $request->validate([
            'phone' => ['required', 'string', 'max:30'],
            'message' => ['required', 'string', 'max:1000'],
        ]);

        $log = $handler->handle(from: $data['phone'], body: $data['message'], source: 'test');

        $toast = match ($log->status) {
            WhatsAppMessageStatus::Saved => ['type' => 'success', 'message' => 'Rate saved from the test message.'],
            default => ['type' => 'warning', 'message' => 'Not saved: '.$log->error],
        };

        Inertia::flash('toast', $toast);

        return to_route('whatsapp.index');
    }
}
