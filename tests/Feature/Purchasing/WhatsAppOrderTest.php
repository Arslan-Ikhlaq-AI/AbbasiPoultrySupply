<?php

namespace Tests\Feature\Purchasing;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\WhatsAppMessageStatus;
use App\Jobs\SendWhatsAppReply;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Order;
use App\Models\User;
use App\Models\Vendor;
use App\Models\WhatsAppMessage;
use App\Services\WhatsApp\InvalidOrderMessage;
use App\Services\WhatsApp\OrderMessageParser;
use App\Services\WhatsApp\RateMessageParser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * WhatsApp automation: the three rate templates for vendors and the three
 * order templates for customers.
 */
class WhatsAppOrderTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.whatsapp.app_secret' => null,
            'services.whatsapp.access_token' => null,
            'services.whatsapp.phone_number_id' => null,
        ]);
    }

    private function send(string $from, string $text, string $id = 'wamid.1', ?int $timestamp = null, string $name = 'Sender'): void
    {
        $this->postJson('/webhooks/whatsapp', [
            'object' => 'whatsapp_business_account',
            'entry' => [['changes' => [['field' => 'messages', 'value' => [
                'contacts' => [['profile' => ['name' => $name], 'wa_id' => $from]],
                'messages' => [[
                    'from' => $from, 'id' => $id, 'type' => 'text',
                    'timestamp' => (string) ($timestamp ?? now()->timestamp),
                    'text' => ['body' => $text],
                ]],
            ]]]]],
        ])->assertOk();
    }

    /**
     * @return array<string, array{0: string, 1: array<string, float>}>
     */
    public static function rateMessages(): array
    {
        return [
            'broiler per kg' => ['BROILER 520', ['broiler' => 520.0]],
            'broiler per maund' => ['BROILER 20800 MAUND', ['broiler' => 520.0]],
            'broiler per 40kg' => ['Broiler rate 20,800 per 40kg', ['broiler' => 520.0]],
            'a big broiler number is a maund rate' => ['broiler 21000', ['broiler' => 525.0]],
            'breeder' => ['Breeder: Rs 410/kg', ['breeder' => 410.0]],
            'layer' => ['LAYER 350', ['layer' => 350.0]],
            'the old piece word means layer' => ['PIECE 350', ['layer' => 350.0]],
            'three types in one message' => ["Salam\nBROILER 20800 MAUND\nBREEDER 410\nLAYER 350", ['broiler' => 520.0, 'breeder' => 410.0, 'layer' => 350.0]],
            'old format still means broiler' => ['RATE 518.50', ['broiler' => 518.5]],
            'urdu' => ['برائلر ۵۲۰', ['broiler' => 520.0]],
        ];
    }

    /**
     * @param  array<string, float>  $expected
     */
    #[DataProvider('rateMessages')]
    public function test_rate_templates_are_read(string $text, array $expected): void
    {
        $rates = [];

        foreach ((new RateMessageParser)->parseAll($text) as $rate) {
            $rates[$rate->type->value] = $rate->rate;
        }

        $this->assertSame($expected, $rates);
    }

    /**
     * @return array<string, array{0: string, 1: array<string, float>, 2?: bool}>
     */
    public static function orderMessages(): array
    {
        return [
            // A customer's kg is what they get in the hand: 38 kg is one maund (stored as 40).
            'broiler kg' => ['ORDER BROILER 190 KG', ['broiler' => 200.0]],
            'broiler kg that is not a round maund' => ['ORDER BROILER 200 KG', ['broiler' => 210.53]],
            'broiler maund' => ['ORDER BROILER 5 MAUND', ['broiler' => 200.0]],
            'breeder' => ['order breeder 50kg', ['breeder' => 50.0]],
            'layer' => ['ORDER LAYER 30', ['layer' => 30.0]],
            'the old piece word means layer' => ['ORDER PIECE 30', ['layer' => 30.0]],
            'no order word' => ['Broiler 1,140 kg', ['broiler' => 1200.0]],
            'several lines' => ["Assalam o Alaikum\nORDER\nBroiler 190 kg\nBreeder 50\nLayer 30\nShukriya", ['broiler' => 200.0, 'breeder' => 50.0, 'layer' => 30.0]],
            'one line with and' => ['Order broiler 95 kg and breeder 40 kg', ['broiler' => 100.0, 'breeder' => 40.0]],
            'tomorrow' => ['kal ke liye broiler 3 maund', ['broiler' => 120.0], true],
            'broiler without a unit is maund' => ['ORDER BROILER 5', ['broiler' => 200.0]],
            'less than one maund' => ['ORDER BROILER 0.25 MAUND', ['broiler' => 10.0]],
            'urdu' => ['آرڈر برائلر ۵ من', ['broiler' => 200.0]],
            'urdu without a unit' => ['آرڈر برائلر ۵', ['broiler' => 200.0]],
        ];
    }

    /**
     * @param  array<string, float>  $expected
     */
    #[DataProvider('orderMessages')]
    public function test_order_templates_are_read(string $text, array $expected, bool $tomorrow = false): void
    {
        $parsed = (new OrderMessageParser)->parse($text);
        $items = [];

        foreach ($parsed->items as $item) {
            $items[$item['poultry_type']->value] = $item['quantity'];
        }

        $this->assertSame($expected, $items);
        $this->assertSame($tomorrow, $parsed->tomorrow);
    }

    /**
     * @return array<string, array{0: string}>
     */
    public static function unclearOrders(): array
    {
        return [
            'no type' => ['Order 200 kg'],
            'no quantity' => ['Order broiler'],
            'breeder in maund' => ['Order breeder 5 maund'],
            'layer in kg' => ['Order layer 5 kg'],
            'only a greeting' => ['Salam bhai'],
        ];
    }

    #[DataProvider('unclearOrders')]
    public function test_unclear_orders_are_not_guessed(string $text): void
    {
        $this->expectException(InvalidOrderMessage::class);

        (new OrderMessageParser)->parse($text);
    }

    public function test_a_vendor_can_send_rates_for_several_types_in_one_message(): void
    {
        $vendor = Vendor::factory()->create(['phone' => '923001234567']);

        $this->send('923001234567', "BROILER 20800 MAUND QTY 1500\nLAYER 350");

        $broiler = DailyRate::where('poultry_type', PoultryType::Broiler)->sole();
        $this->assertSame('520.0000', $broiler->rate);
        $this->assertSame(1500, $broiler->quantity);
        $this->assertSame($vendor->id, $broiler->vendor_id);
        $this->assertSame('350.0000', DailyRate::where('poultry_type', PoultryType::Layer)->sole()->rate);
        $this->assertSame('rate', WhatsAppMessage::sole()->kind);
    }

    public function test_a_known_customer_creates_an_order_and_gets_a_confirmation(): void
    {
        Bus::fake();
        config(['services.whatsapp.access_token' => 'token', 'services.whatsapp.phone_number_id' => 'PNID']);
        $customer = Customer::factory()->create(['phone' => '923005556667']);

        $this->send('923005556667', "ORDER BROILER 5 MAUND\nORDER LAYER 30");

        $order = Order::sole();
        $this->assertSame($customer->id, $order->customer_id);
        $this->assertSame(OrderStatus::Pending, $order->status);
        $this->assertSame('whatsapp', $order->source);
        $this->assertSame(today()->toDateString(), $order->delivery_date);
        $this->assertSame(['broiler' => '200.00', 'layer' => '30.00'], $order->items->pluck('quantity', 'poultry_type.value')->all());

        $log = WhatsAppMessage::sole();
        $this->assertSame(WhatsAppMessageStatus::OrderCreated, $log->status);
        $this->assertSame($order->id, $log->order_id);

        Bus::assertDispatchedAfterResponse(
            SendWhatsAppReply::class,
            fn (SendWhatsAppReply $job) => str_contains($job->body, 'order received') && str_contains($job->body, 'Broiler: 5 maund (190 kg)'),
        );
    }

    public function test_kal_means_delivery_tomorrow(): void
    {
        Customer::factory()->create(['phone' => '923005556667']);
        $sentAt = Carbon::parse('2026-12-02 21:30', config('app.timezone'));

        $this->send('923005556667', 'Kal broiler 100 kg', timestamp: $sentAt->timestamp);

        $this->assertSame('2026-12-03', Order::sole()->delivery_date);
    }

    public function test_an_unknown_number_that_orders_becomes_a_new_customer_to_check(): void
    {
        $this->send('923331112223', 'ORDER BREEDER 50 KG', name: 'Bismillah Chicken Shop');

        $customer = Customer::sole();
        $this->assertSame('Bismillah Chicken Shop', $customer->name);
        $this->assertSame('923331112223', $customer->phone);
        $this->assertTrue($customer->needs_review);
        $this->assertSame('whatsapp', $customer->source);

        $this->assertSame(OrderStatus::NeedsConfirmation, Order::sole()->status);
        $this->assertSame(WhatsAppMessageStatus::OrderCreated, WhatsAppMessage::sole()->status);
    }

    public function test_an_unknown_number_without_an_order_is_only_logged(): void
    {
        $this->send('923331112223', 'Breeder 50 kg');

        $this->assertSame(0, Customer::count());
        $this->assertSame(0, Order::count());
        $this->assertSame(WhatsAppMessageStatus::UnknownVendor, WhatsAppMessage::sole()->status);
    }

    public function test_an_unclear_order_waits_for_a_person(): void
    {
        Customer::factory()->create(['phone' => '923005556667']);

        $this->send('923005556667', 'Order 200 kg bhej dein', 'wamid.A');
        $this->send('923005556667', 'ok shukriya', 'wamid.B');

        $this->assertSame(0, Order::count());
        $this->assertSame(WhatsAppMessageStatus::NeedsReview, WhatsAppMessage::where('wa_message_id', 'wamid.A')->sole()->status);
        // Plain chat is logged but does not ask for attention.
        $this->assertSame(WhatsAppMessageStatus::InvalidFormat, WhatsAppMessage::where('wa_message_id', 'wamid.B')->sole()->status);

        $this->actingAs(User::factory()->create())
            ->get(route('whatsapp.index'))
            ->assertInertia(fn ($page) => $page->has('review', 1)->where('review.0.kind', 'order'));
    }

    public function test_the_same_order_sent_twice_is_created_once(): void
    {
        Customer::factory()->create(['phone' => '923005556667']);

        // Meta re-delivers the same message id ...
        $this->send('923005556667', 'ORDER BROILER 200 KG', 'wamid.SAME');
        $this->send('923005556667', 'ORDER BROILER 200 KG', 'wamid.SAME');
        // ... and the customer presses send again a minute later.
        $this->send('923005556667', 'ORDER BROILER 200 KG', 'wamid.AGAIN');

        $this->assertSame(1, Order::count());
        $this->assertSame(WhatsAppMessageStatus::Duplicate, WhatsAppMessage::where('wa_message_id', 'wamid.AGAIN')->sole()->status);
    }

    public function test_a_second_different_order_on_the_same_day_must_be_checked(): void
    {
        Customer::factory()->create(['phone' => '923005556667']);

        $this->send('923005556667', 'ORDER BROILER 200 KG', 'wamid.A');
        $this->send('923005556667', 'ORDER BROILER 250 KG', 'wamid.B');

        $this->assertSame(
            [OrderStatus::Pending, OrderStatus::NeedsConfirmation],
            Order::orderBy('id')->get()->pluck('status')->all(),
        );
    }

    public function test_someone_who_is_both_vendor_and_customer_is_understood_by_the_word_order(): void
    {
        Vendor::factory()->create(['phone' => '923001234567']);
        Customer::factory()->create(['phone' => '923001234567']);

        $this->send('923001234567', 'BROILER 520', 'wamid.A');
        $this->send('923001234567', 'ORDER BROILER 95 KG', 'wamid.B');

        $this->assertSame(1, DailyRate::count());
        $this->assertSame('100.00', Order::sole()->items()->sole()->quantity);
    }

    public function test_a_checked_message_leaves_the_attention_list(): void
    {
        Customer::factory()->create(['phone' => '923005556667']);
        $this->send('923005556667', 'Order 200 kg');
        $message = WhatsAppMessage::sole();

        $this->actingAs(User::factory()->create())
            ->post(route('whatsapp.resolve', $message))
            ->assertRedirect(route('whatsapp.index'));

        $this->assertNotNull($message->fresh()->resolved_at);
    }
}
