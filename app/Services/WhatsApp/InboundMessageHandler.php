<?php

namespace App\Services\WhatsApp;

use App\Enums\OrderStatus;
use App\Enums\RateSource;
use App\Enums\WhatsAppMessageStatus;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use App\Services\OrderService;
use App\Services\RateService;
use App\Support\Farm;
use App\Support\PhoneNumber;
use Carbon\CarbonInterface;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Turns one incoming WhatsApp message into a vendor rate or a customer order
 * (when it can) and always logs what happened, so the WhatsApp page can show it.
 *
 * Who is writing decides what the message means:
 *   a vendor's number     -> daily rate(s)
 *   a customer's number   -> an order
 *   an unknown number     -> an order only if it clearly says "order"; the customer
 *                            is created and the order waits for a person to check it
 *
 * Anything unclear is kept as "needs review" instead of being guessed.
 */
class InboundMessageHandler
{
    /** The same text from the same number within this many minutes is a repeat, not a second order. */
    private const DUPLICATE_MINUTES = 10;

    public function __construct(
        private readonly RateMessageParser $rates,
        private readonly OrderMessageParser $orders,
        private readonly RateService $rateService,
        private readonly OrderService $orderService,
    ) {}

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

        $log = new WhatsAppMessage([
            'wa_message_id' => $waMessageId,
            'from_phone' => $phone,
            'contact_name' => $contactName,
            'body' => $body,
            'source' => $source,
            'received_at' => $receivedAt,
        ]);

        try {
            return DB::transaction(function () use ($log, $type) {
                $this->process($log, $type);
                $log->save();

                return $log;
            });
        } catch (UniqueConstraintViolationException $e) {
            // The same message arrived twice at the same moment; keep the first.
            return $this->find((string) $waMessageId) ?? throw $e;
        }
    }

    /**
     * Text to send back to the sender, or null when no reply should be sent.
     */
    public function replyFor(WhatsAppMessage $message): ?string
    {
        if ($message->from_phone === '') {
            return null; // No number to reply to.
        }

        $isCustomer = $message->kind === 'order' || ($message->customer_id !== null && $message->vendor_id === null);

        return match ($message->status) {
            WhatsAppMessageStatus::Saved => $this->rateReply($message),
            WhatsAppMessageStatus::OrderCreated => $this->orderReply($message),
            WhatsAppMessageStatus::NeedsReview,
            WhatsAppMessageStatus::InvalidFormat,
            WhatsAppMessageStatus::Unsupported => $isCustomer
                ? "Sorry, we couldn't read your order.\nPlease send it like:\n".OrderMessageParser::EXAMPLE.$this->formLinkLine($message)
                : "Sorry, we couldn't read a rate in your message.\nPlease send it like:\nBROILER 20800 MAUND\nFARM Al-Noor Poultry Farm\nADDRESS Sheikhupura Road\nCONTACT 0300 1234567".$this->formLinkLine($message),
            default => null, // Unknown or inactive senders and repeats get no reply.
        };
    }

    /** "Or fill this form: ..." with the sender's own form link, when we know who they are. */
    private function formLinkLine(WhatsAppMessage $message): string
    {
        $isCustomer = $message->kind === 'order' || ($message->customer_id !== null && $message->vendor_id === null);
        $owner = $isCustomer ? $message->customer : $message->vendor;

        if ($owner === null || ! $owner->is_active) {
            return '';
        }

        return $isCustomer
            ? "\n\nOr place your order here:\n".$owner->formUrl()
            : "\n\nOr fill in your rate here:\n".$owner->formUrl();
    }

    private function process(WhatsAppMessage $log, string $type): void
    {
        // WhatsApp lets people hide their number behind a username. Without a number we
        // cannot tell who it is, and must never save them all as one customer.
        if ($log->from_phone === '') {
            $this->mark(
                $log,
                $type !== 'text' || MessageText::hasDigits($log->body) || $this->orders->mentionsOrder($log->body)
                    ? WhatsAppMessageStatus::NeedsReview
                    : WhatsAppMessageStatus::UnknownVendor,
                'This person hides their phone number on WhatsApp, so the app cannot tell who it is.',
            );

            return;
        }

        $vendor = Vendor::query()->where('phone', $log->from_phone)->first();
        $customer = Customer::query()->where('phone', $log->from_phone)->first();

        $log->vendor_id = $vendor?->id;
        $log->customer_id = $customer?->id;

        if ($type !== 'text') {
            $this->mark($log, WhatsAppMessageStatus::Unsupported, 'Only text messages can be read. Open WhatsApp to see this one.');

            return;
        }

        $saysOrder = $this->orders->mentionsOrder($log->body);

        match (true) {
            $vendor !== null && ($customer === null || ! $saysOrder) => $this->handleRate($log, $vendor),
            $customer !== null => $this->handleOrder($log, $customer),
            $saysOrder => $this->handleNewCustomerOrder($log),
            default => $this->mark($log, WhatsAppMessageStatus::UnknownVendor, 'This number is not saved as a vendor or a customer.'),
        };
    }

    private function handleRate(WhatsAppMessage $log, Vendor $vendor): void
    {
        $log->kind = 'rate';

        if (! $vendor->is_active) {
            $this->mark($log, WhatsAppMessageStatus::InactiveVendor, 'This vendor is marked inactive.');

            return;
        }

        try {
            $parsed = $this->rates->parseAll($log->body);
        } catch (InvalidRateMessage $e) {
            $this->markUnreadable($log, $e->getMessage());

            return;
        }

        $saved = [];

        foreach ($parsed as $rate) {
            $saved[] = $this->rateService->record(
                $vendor,
                $rate->type,
                $log->received_at->toDateString(),
                $rate->rate,
                $rate->quantity,
                $rate->note,
                RateSource::WhatsApp,
                farm: $rate->farm,
            );

        }

        $log->daily_rate_id = $saved[0]->id;
        $this->mark($log, WhatsAppMessageStatus::Saved);
    }

    private function handleOrder(WhatsAppMessage $log, Customer $customer): void
    {
        $log->kind = 'order';

        if (! $customer->is_active) {
            $this->mark($log, WhatsAppMessageStatus::InactiveVendor, 'This customer is marked inactive.');

            return;
        }

        try {
            $parsed = $this->orders->parse($log->body, (float) $customer->broiler_kg_per_maund);
        } catch (InvalidOrderMessage $e) {
            $this->markUnreadable($log, $e->getMessage());

            return;
        }

        if ($this->isRepeat($log)) {
            $this->mark($log, WhatsAppMessageStatus::Duplicate, 'The same order was sent a few minutes ago, so this one was ignored.');

            return;
        }

        $date = $this->deliveryDate($log, $parsed);
        $hasOrderAlready = $customer->orders()
            ->where('delivery_date', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->exists();

        $hint = match (true) {
            $customer->needs_review => 'New customer: check the name and address.',
            $hasOrderAlready => 'This customer already has an order for this day. Check if this is extra or a correction.',
            default => null,
        };

        $this->createOrder($log, $customer, $parsed, $date, $hint);
    }

    private function handleNewCustomerOrder(WhatsAppMessage $log): void
    {
        $log->kind = 'order';

        try {
            $parsed = $this->orders->parse($log->body);
        } catch (InvalidOrderMessage $e) {
            $this->mark($log, WhatsAppMessageStatus::NeedsReview, 'Order from a number we do not know: '.$e->getMessage());

            return;
        }

        $customer = Customer::create([
            'name' => $log->contact_name ?: 'New customer '.PhoneNumber::display($log->from_phone),
            'phone' => $log->from_phone,
            'needs_review' => true,
            'source' => 'whatsapp',
        ]);

        $log->customer_id = $customer->id;

        $this->createOrder($log, $customer, $parsed, $this->deliveryDate($log, $parsed), 'New customer: check the name and address.');
    }

    private function createOrder(WhatsAppMessage $log, Customer $customer, ParsedOrder $parsed, string $date, ?string $hint): void
    {
        $order = $this->orderService->create(
            $customer,
            $date,
            $parsed->items,
            source: 'whatsapp',
            status: $hint === null ? OrderStatus::Pending : OrderStatus::NeedsConfirmation,
        );

        $log->order_id = $order->id;
        $this->mark($log, WhatsAppMessageStatus::OrderCreated, $hint);
    }

    private function deliveryDate(WhatsAppMessage $log, ParsedOrder $parsed): string
    {
        return $parsed->tomorrow
            ? $log->received_at->addDay()->toDateString()
            : $log->received_at->toDateString();
    }

    /** The same sender sent the same text a moment ago and it already became an order. */
    private function isRepeat(WhatsAppMessage $log): bool
    {
        return WhatsAppMessage::query()
            ->where('from_phone', $log->from_phone)
            ->where('status', WhatsAppMessageStatus::OrderCreated)
            ->where('body', $log->body)
            ->where('received_at', '>=', $log->received_at->subMinutes(self::DUPLICATE_MINUTES))
            ->exists();
    }

    /**
     * A message with numbers in it was probably a real rate or order, so a
     * person should look. Plain chat ("ok thanks") is only logged.
     */
    private function markUnreadable(WhatsAppMessage $log, string $reason): void
    {
        $this->mark(
            $log,
            MessageText::hasDigits($log->body) ? WhatsAppMessageStatus::NeedsReview : WhatsAppMessageStatus::InvalidFormat,
            $reason,
        );
    }

    private function mark(WhatsAppMessage $log, WhatsAppMessageStatus $status, ?string $error = null): void
    {
        $log->status = $status;
        $log->error = $error;
    }

    private function rateReply(WhatsAppMessage $message): ?string
    {
        if ($message->vendor_id === null) {
            return null;
        }

        $date = $message->received_at->toDateString();
        $rates = DailyRate::query()
            ->where('vendor_id', $message->vendor_id)
            ->where('rate_date', $date)
            ->orderBy('poultry_type')
            ->get();

        if ($rates->isEmpty()) {
            return null;
        }

        // Each rate the way vendors quote it: broiler per maund, breeder per kg, layer per piece.
        $lines = $rates->map(fn (DailyRate $rate) => sprintf(
            '%s: %s%s',
            $rate->poultry_type->label(),
            $rate->poultry_type->formatRate($rate->rate),
            $rate->quantity ? sprintf(' (%s available)', number_format($rate->quantity)) : '',
        ));

        // The farm to collect from, so the vendor can check it.
        $farm = $rates->map(fn (DailyRate $rate) => Farm::of($rate)->toArray())->filter()->first();

        if ($farm !== null) {
            $lines->push('Farm: '.collect([$farm['name'], $farm['address'], $farm['phone_display']])->filter()->implode(', '));
        }

        return sprintf(
            "✅ %s: rate saved for %s\n%s\nThank you!",
            config('app.name'),
            $message->received_at->format('D j M'),
            $lines->implode("\n"),
        );
    }

    private function orderReply(WhatsAppMessage $message): ?string
    {
        $order = $message->order;

        if (! $order instanceof Order) {
            return null;
        }

        $lines = $order->items->map(
            fn (OrderItem $item) => $item->poultry_type->label().': '.$item->describe($item->quantity),
        );

        $reply = sprintf(
            "✅ %s: order received\n%s\nDelivery: %s\nThank you!",
            config('app.name'),
            $lines->implode("\n"),
            Carbon::parse($order->delivery_date)->format('D j M'),
        );

        return $message->customer?->needs_review
            ? $reply."\n\nPlease send your name and delivery address so we can confirm your order."
            : $reply;
    }

    private function find(string $waMessageId): ?WhatsAppMessage
    {
        return WhatsAppMessage::query()->where('wa_message_id', $waMessageId)->first();
    }
}
