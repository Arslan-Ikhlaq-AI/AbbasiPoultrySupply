<?php

namespace App\Services\WhatsApp;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;

/**
 * Talks to the WhatsApp Cloud API: sends replies, and checks or changes how
 * Meta is set up for our business phone number.
 */
class WhatsAppClient
{
    public function __construct(private readonly WhatsAppSettings $settings) {}

    public function isConfigured(): bool
    {
        return $this->settings->has(WhatsAppSettings::ACCESS_TOKEN)
            && $this->settings->has(WhatsAppSettings::PHONE_NUMBER_ID);
    }

    /**
     * @throws RequestException
     */
    public function sendText(string $to, string $body): void
    {
        $this->request()
            ->post($this->numberUrl().'/messages', [
                'messaging_product' => 'whatsapp',
                'to' => $to,
                'type' => 'text',
                'text' => ['body' => $body, 'preview_url' => false],
            ])
            ->throw();
    }

    /**
     * Our business number as Meta knows it, and the address Meta sends its
     * messages to. Fails when the access token or the phone number ID is wrong.
     *
     * @return array{number: string|null, name: string|null, sends_to: string|null}
     *
     * @throws RequestException
     */
    public function number(): array
    {
        $data = $this->request()
            ->get($this->numberUrl(), ['fields' => 'display_phone_number,verified_name,webhook_configuration'])
            ->throw()
            ->json();

        // Meta uses the first of these that is set: the number's own address,
        // the WhatsApp account's, then the app's.
        $webhook = $data['webhook_configuration'] ?? [];

        return [
            'number' => $data['display_phone_number'] ?? null,
            'name' => $data['verified_name'] ?? null,
            'sends_to' => ($webhook['phone_number'] ?? null)
                ?: ($webhook['whatsapp_business_account'] ?? null)
                ?: ($webhook['application'] ?? null),
        ];
    }

    /**
     * Tell Meta to send this number's messages to the given address, whatever
     * the app's own webhook address is. Meta calls the address once with the
     * verify token before it accepts it.
     *
     * @throws RequestException
     */
    public function sendMessagesTo(string $callbackUrl, string $verifyToken): void
    {
        $this->request()
            ->post($this->numberUrl(), [
                'webhook_configuration' => [
                    'override_callback_uri' => $callbackUrl,
                    'verify_token' => $verifyToken,
                ],
            ])
            ->throw();
    }

    /** Meta's own words for what went wrong, when it gave any. */
    public static function errorMessage(RequestException $e): string
    {
        $error = $e->response->json('error');

        return is_array($error)
            ? (string) ($error['error_user_msg'] ?? $error['message'] ?? $e->getMessage())
            : $e->getMessage();
    }

    private function request(): PendingRequest
    {
        return Http::withToken($this->settings->accessToken())->acceptJson()->timeout(15);
    }

    private function numberUrl(): string
    {
        return sprintf(
            'https://graph.facebook.com/%s/%s',
            $this->settings->graphVersion(),
            $this->settings->phoneNumberId(),
        );
    }
}
