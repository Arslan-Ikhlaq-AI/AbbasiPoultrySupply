<?php

namespace Tests\Feature\Api;

use App\Enums\OrderStatus;
use App\Models\Customer;
use App\Models\Order;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\JsonResponse;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Orders sent by the public website. */
class WebsiteOrderTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.website.key' => 'website-key']);
    }

    /**
     * @param  array<string, mixed>  $change
     * @return TestResponse<JsonResponse>
     */
    private function send(array $change = [], string $key = 'website-key'): TestResponse
    {
        return $this->withToken($key)->postJson('/api/v1/website/orders', [
            'phone' => '0300 1234567',
            'delivery_date' => today()->addDays(3)->toDateString(),
            'items' => [
                ['poultry_type' => 'broiler', 'quantity' => 5, 'unit' => 'maund'],
                ['poultry_type' => 'layer', 'quantity' => 30, 'unit' => 'piece'],
            ],
            ...$change,
        ]);
    }

    public function test_a_new_number_becomes_a_customer_with_an_order_to_check(): void
    {
        $this->send()->assertCreated()->assertJsonPath('data.number', '#1');

        $customer = Customer::sole();
        $this->assertSame('923001234567', $customer->phone);
        $this->assertTrue($customer->needs_review);
        $this->assertSame('website', $customer->source);

        $order = Order::sole();
        $this->assertSame(OrderStatus::NeedsConfirmation, $order->status);
        $this->assertSame('website', $order->source);
        $this->assertSame(today()->addDays(3)->toDateString(), $order->delivery_date);
        $this->assertEquals(['broiler' => 200, 'layer' => 30], $order->items->mapWithKeys(
            fn ($item) => [$item->poultry_type->value => (float) $item->quantity],
        )->all());
    }

    public function test_a_known_number_gets_the_order_but_it_still_waits_and_says_nothing_about_them(): void
    {
        $customer = Customer::factory()->create(['phone' => '923001234567', 'name' => 'Madina Chicken', 'needs_review' => false]);

        $this->send()->assertCreated()->assertDontSee('Madina')->assertExactJsonStructure(['data' => ['id', 'number', 'delivery_date']]);

        $this->assertSame($customer->id, Order::sole()->customer_id);
        $this->assertSame(OrderStatus::NeedsConfirmation, Order::sole()->status);
        $this->assertFalse($customer->refresh()->needs_review);
    }

    public function test_pressing_twice_makes_one_order_but_a_different_one_is_kept(): void
    {
        $first = $this->send()->assertCreated()->json('data.id');
        $this->send()->assertOk()->assertJsonPath('data.id', $first);
        $this->send(['items' => [['poultry_type' => 'breeder', 'quantity' => 50]]])->assertCreated();

        $this->assertSame(2, Order::count());
    }

    public function test_only_the_website_may_send(): void
    {
        $this->send(key: 'wrong')->assertUnauthorized();

        config(['services.website.key' => null]);
        $this->send(key: '')->assertUnauthorized();

        $this->assertSame(0, Order::count());
    }

    /** @return array<string, array{array<string, mixed>, string}> */
    public static function mistakes(): array
    {
        return [
            'no phone' => [['phone' => ''], 'phone'],
            'half a phone number' => [['phone' => '123'], 'phone'],
            'a day that has passed' => [['delivery_date' => '2020-01-01'], 'delivery_date'],
            'nothing ordered' => [['items' => []], 'items'],
            'zero' => [['items' => [['poultry_type' => 'broiler', 'quantity' => 0]]], 'items.0.quantity'],
            'breeder in maunds' => [['items' => [['poultry_type' => 'breeder', 'quantity' => 1, 'unit' => 'maund']]], 'items.0.unit'],
            'the same bird twice' => [['items' => [['poultry_type' => 'layer', 'quantity' => 1], ['poultry_type' => 'layer', 'quantity' => 2]]], 'items.0.poultry_type'],
        ];
    }

    /** @param  array<string, mixed>  $change */
    #[DataProvider('mistakes')]
    public function test_a_mistake_saves_nothing(array $change, string $field): void
    {
        $this->send($change)->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertSame(0, Customer::count());
    }
}
