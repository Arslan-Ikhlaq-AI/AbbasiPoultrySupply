<?php

namespace App\Services\WhatsApp;

use App\Enums\RateSource;
use App\Enums\WhatsAppMessageStatus;
use App\Models\DailyRate;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use App\Support\PhoneNumber;
use Carbon\CarbonInterface;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Turns one incoming WhatsApp message into a daily rate (when it can) and
 * always logs what happened, so the WhatsApp page can show it.
 */
class InboundRateMessageHandler
{
    public function __construct(private readonly RateMessageParser $parser) {}

    public function handle(
        string $from,
        ?string $body,
        string $type = 'text',
        ?string $waMessageId = null,
        ?CarbonInterface $sentAt = null,
        ?string $contactName = null,
        string $source = 'webhook',
    ): WhatsAppMessage {
        if ($waMessageId !== null && ($existing = $this->find($waMessageId))) {
            return $existing; // Meta re-delivered a message we already handled.
        }

        $phone = PhoneNumber::normalize($from) ?? (preg_replace('/\D+/', '', $from) ?: $from);
        $receivedAt = Carbon::instance($sentAt ?? now())->setTimezone(config('app.timezone'));
        $vendor = Vendor::query()->where('phone', $phone)->first();

        try {
            return DB::transaction(function () use ($vendor, $type, $body, $receivedAt, $phone, $contactName, $source, $waMessageId) {
                [$status, $error, $rate] = $this->process($vendor, $type, $body, $receivedAt);

                return WhatsAppMessage::create([
                    'wa_message_id' => $waMessageId,
                    'from_phone' => $phone,
                    'contact_name' => $contactName,
                    'vendor_id' => $vendor?->id,
                    'body' => $body,
                    'source' => $source,
                    'status' => $status,
                    'error' => $error,
                    'daily_rate_id' => $rate?->id,
                    'received_at' => $receivedAt,
                ]);
            });
        } catch (UniqueConstraintViolationException $e) {
            // The same message arrived twice at the same moment; keep the first.
            return $this->find((string) $waMessageId) ?? throw $e;
        }
    }

    /**
     * Text to send back to the vendor, or null when no reply should be sent.
     */
    public function replyFor(WhatsAppMessage $message): ?string
    {
        $rate = $message->dailyRate;

        return match ($message->status) {
            WhatsAppMessageStatus::Saved => $rate ? sprintf(
                "✅ %s: rate saved\nRs %s/kg for %s%s\nThank you!",
                config('app.name'),
                rtrim(rtrim(number_format((float) $rate->rate, 2), '0'), '.'),
                Carbon::parse($rate->rate_date)->format('D j M'),
                $rate->quantity ? sprintf(' (%s birds)', number_format($rate->quantity)) : '',
            ) : null,
            WhatsAppMessageStatus::InvalidFormat, WhatsAppMessageStatus::Unsupported => "Sorry, we couldn't read a rate in your message.\nPlease send it like:\nRATE 520\nor\nRATE 520 QTY 1500",
            default => null, // Unknown or inactive senders get no reply.
        };
    }

    /**
     * @return array{0: WhatsAppMessageStatus, 1: string|null, 2: DailyRate|null}
     */
    private function process(?Vendor $vendor, string $type, ?string $body, CarbonInterface $receivedAt): array
    {
        if ($type !== 'text') {
            return [WhatsAppMessageStatus::Unsupported, 'Only text messages can be read.', null];
        }

        if (! $vendor) {
            return [WhatsAppMessageStatus::UnknownVendor, 'This number is not registered as a vendor.', null];
        }

        if (! $vendor->is_active) {
            return [WhatsAppMessageStatus::InactiveVendor, 'This vendor is marked inactive.', null];
        }

        try {
            $parsed = $this->parser->parse($body);
        } catch (InvalidRateMessage $e) {
            return [WhatsAppMessageStatus::InvalidFormat, $e->getMessage(), null];
        }

        $rate = DailyRate::updateOrCreate(
            ['vendor_id' => $vendor->id, 'rate_date' => $receivedAt->toDateString()],
            [
                'rate' => $parsed->rate,
                'quantity' => $parsed->quantity,
                'note' => $parsed->note,
                'source' => RateSource::WhatsApp,
                'recorded_by' => null,
            ],
        );

        return [WhatsAppMessageStatus::Saved, null, $rate];
    }

    private function find(string $waMessageId): ?WhatsAppMessage
    {
        return WhatsAppMessage::query()->where('wa_message_id', $waMessageId)->first();
    }
}
