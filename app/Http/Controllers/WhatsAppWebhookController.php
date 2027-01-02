<?php

namespace App\Http\Controllers;

use App\Jobs\SendWhatsAppReply;
use App\Services\WhatsApp\InboundMessageHandler;
use App\Services\WhatsApp\ReplyAllowance;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Throwable;

/**
 * Endpoint for Meta's WhatsApp Cloud API webhook.
 *
 * GET  /webhooks/whatsapp  one-time verification when the webhook is set up in Meta
 * POST /webhooks/whatsapp  incoming messages (and delivery statuses, which are ignored)
 */
class WhatsAppWebhookController extends Controller
{
    public function __construct(private readonly WhatsAppSettings $settings) {}

    public function verify(Request $request): Response
    {
        $token = $this->settings->verifyToken();

        // PHP turns "hub.mode" into "hub_mode" when parsing the query string.
        $valid = $request->query('hub_mode') === 'subscribe'
            && $token !== ''
            && hash_equals($token, (string) $request->query('hub_verify_token'));

        return $valid
            ? response((string) $request->query('hub_challenge'), 200, ['Content-Type' => 'text/plain'])
            : response('Verification failed', 403);
    }

    public function receive(Request $request, InboundMessageHandler $handler, WhatsAppClient $client, ReplyAllowance $allowance): JsonResponse
    {
        if (! $this->hasValidSignature($request)) {
            return response()->json(['error' => 'Invalid signature'], 401);
        }

        foreach ($request->input('entry', []) as $entry) {
            foreach ($entry['changes'] ?? [] as $change) {
                $value = $change['value'] ?? [];

                if (! $this->isForOurNumber($value)) {
                    continue;
                }

                $names = [];

                foreach ($value['contacts'] ?? [] as $contact) {
                    $name = $contact['profile']['name'] ?? $contact['profile']['username'] ?? null;

                    // People who hide their number come with a user_id only.
                    foreach (['wa_id', 'user_id'] as $key) {
                        if (filled($contact[$key] ?? null)) {
                            $names[(string) $contact[$key]] = $name;
                        }
                    }
                }

                foreach ($value['messages'] ?? [] as $message) {
                    try {
                        $log = $handler->handle(
                            from: (string) ($message['from'] ?? ''),
                            body: $message['text']['body'] ?? null,
                            type: (string) ($message['type'] ?? 'text'),
                            waMessageId: $message['id'] ?? null,
                            sentAt: isset($message['timestamp']) ? Carbon::createFromTimestamp((int) $message['timestamp']) : null,
                            contactName: $names[$message['from'] ?? $message['from_user_id'] ?? ''] ?? null,
                        );

                        $reply = $log->wasRecentlyCreated ? $handler->replyFor($log) : null;

                        // The rate or order is saved either way. The reply is skipped once the
                        // free replies of the month are used, so WhatsApp never costs money.
                        if ($reply !== null && $client->isConfigured() && $allowance->hasRoom()) {
                            SendWhatsAppReply::dispatchAfterResponse($log->from_phone, $reply, $log->id);
                        }
                    } catch (Throwable $e) {
                        // Keep going: one bad message must not make Meta retry the whole batch.
                        report($e);
                    }
                }
            }
        }

        return response()->json(['status' => 'ok']);
    }

    /**
     * One Meta app can carry several numbers (a test number and the real one).
     * Once our phone number ID is saved, messages written to any other number
     * are left alone, so a test message never becomes a real order here.
     *
     * @param  array<string, mixed>  $value
     */
    private function isForOurNumber(array $value): bool
    {
        $ours = $this->settings->phoneNumberId();
        $theirs = (string) ($value['metadata']['phone_number_id'] ?? '');

        return $ours === '' || $theirs === '' || $ours === $theirs;
    }

    /**
     * Meta signs every request with the App Secret (X-Hub-Signature-256).
     * Without an app secret the check is skipped (the WhatsApp page warns about it).
     */
    private function hasValidSignature(Request $request): bool
    {
        $secret = $this->settings->appSecret();

        if ($secret === '') {
            return true;
        }

        $expected = 'sha256='.hash_hmac('sha256', $request->getContent(), $secret);

        return hash_equals($expected, (string) $request->header('X-Hub-Signature-256'));
    }
}
