<?php

namespace App\Http\Controllers;

use App\Jobs\SendWhatsAppReply;
use App\Services\WhatsApp\InboundMessageHandler;
use App\Services\WhatsApp\WhatsAppClient;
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
    public function verify(Request $request): Response
    {
        $token = (string) config('services.whatsapp.verify_token');

        // PHP turns "hub.mode" into "hub_mode" when parsing the query string.
        $valid = $request->query('hub_mode') === 'subscribe'
            && $token !== ''
            && hash_equals($token, (string) $request->query('hub_verify_token'));

        return $valid
            ? response((string) $request->query('hub_challenge'), 200, ['Content-Type' => 'text/plain'])
            : response('Verification failed', 403);
    }

    public function receive(Request $request, InboundMessageHandler $handler, WhatsAppClient $client): JsonResponse
    {
        if (! $this->hasValidSignature($request)) {
            return response()->json(['error' => 'Invalid signature'], 401);
        }

        foreach ($request->input('entry', []) as $entry) {
            foreach ($entry['changes'] ?? [] as $change) {
                $value = $change['value'] ?? [];
                $names = [];

                foreach ($value['contacts'] ?? [] as $contact) {
                    $names[(string) ($contact['wa_id'] ?? '')] = $contact['profile']['name'] ?? null;
                }

                foreach ($value['messages'] ?? [] as $message) {
                    try {
                        $log = $handler->handle(
                            from: (string) ($message['from'] ?? ''),
                            body: $message['text']['body'] ?? null,
                            type: (string) ($message['type'] ?? 'text'),
                            waMessageId: $message['id'] ?? null,
                            sentAt: isset($message['timestamp']) ? Carbon::createFromTimestamp((int) $message['timestamp']) : null,
                            contactName: $names[$message['from'] ?? ''] ?? null,
                        );

                        $reply = $log->wasRecentlyCreated ? $handler->replyFor($log) : null;

                        if ($reply !== null && $client->isConfigured()) {
                            SendWhatsAppReply::dispatchAfterResponse($log->from_phone, $reply);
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
     * Meta signs every request with the App Secret (X-Hub-Signature-256).
     * Without WHATSAPP_APP_SECRET the check is skipped (the WhatsApp page warns about it).
     */
    private function hasValidSignature(Request $request): bool
    {
        $secret = (string) config('services.whatsapp.app_secret');

        if ($secret === '') {
            return true;
        }

        $expected = 'sha256='.hash_hmac('sha256', $request->getContent(), $secret);

        return hash_equals($expected, (string) $request->header('X-Hub-Signature-256'));
    }
}
