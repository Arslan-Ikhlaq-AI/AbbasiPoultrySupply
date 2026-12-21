<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\ReportService;
use App\Services\StockService;
use App\Services\WhatsApp\OrderMessageParser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A maund is bought as 40 kg. How many kg the customer gets for it is set per
 * customer (38 for most, 37, 37.5 or 39 for some) and can be changed on one
 * order. Stock and money stay counted in maund.
 */
class KgPerMaundTest extends TestCase
{
    use RefreshDatabase;

    private const TODAY = '2026-12-22';

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(self::TODAY.' 09:00');
    }

    public function test_it_is_set_on_the_customer_and_38_when_left_empty(): void
    {
        $this->actingAs(User::factory()->create());
        $form = ['name' => 'Royal Caterers', 'phone' => '0300 1234567'];

        $this->post(route('customers.store'), [...$form, 'broiler_kg_per_maund' => '37.5'])->assertSessionHasNoErrors();
        $customer = Customer::sole();
        $this->assertSame('37.50', $customer->broiler_kg_per_maund);

        // Not sent: it stays. Emptied: the standard.
        $this->put(route('customers.update', $customer), $form)->assertSessionHasNoErrors();
        $this->assertSame('37.50', $customer->fresh()->broiler_kg_per_maund);
        $this->put(route('customers.update', $customer), [...$form, 'broiler_kg_per_maund' => ''])->assertSessionHasNoErrors();
        $this->assertSame('38.00', $customer->fresh()->broiler_kg_per_maund);

        // Never more than was bought.
        foreach (['41', '20', '37.555', 'abc'] as $wrong) {
            $this->put(route('customers.update', $customer), [...$form, 'broiler_kg_per_maund' => $wrong])->assertSessionHasErrors('broiler_kg_per_maund');
        }
    }

    public function test_an_order_starts_with_the_customers_kg_and_can_have_its_own(): void
    {
        $this->actingAs(User::factory()->create());
        $this->setSellingRates(self::TODAY);
        $customer = Customer::factory()->create(['broiler_kg_per_maund' => 37.5]);
        $line = ['poultry_type' => 'broiler', 'quantity' => 10, 'unit' => 'maund', 'rate' => 560];

        $this->post(route('orders.store'), ['customer_id' => $customer->id, 'delivery_date' => self::TODAY, 'items' => [$line]])->assertSessionHasNoErrors();
        $order = Order::sole();
        $this->assertSame('10 maund (375 kg)', $order->items->first()->describe(400));
        // The full maund is paid.
        $this->assertSame(224000.0, $order->estimatedAmount());

        // Changed for this order only.
        $this->put(route('orders.update', $order), ['delivery_date' => self::TODAY, 'items' => [[...$line, 'kg_per_maund' => 39]]])->assertSessionHasNoErrors();
        $this->assertSame('39.00', $order->items()->sole()->kg_per_maund);
        $this->assertSame('37.50', $customer->fresh()->broiler_kg_per_maund);
        $this->assertSame(224000.0, $order->fresh()->estimatedAmount());

        // Not said: the order keeps its own, also when the customer changes later.
        $customer->update(['broiler_kg_per_maund' => 37]);
        $this->put(route('orders.update', $order), ['delivery_date' => self::TODAY, 'items' => [$line]])->assertSessionHasNoErrors();
        $this->assertSame('39.00', $order->items()->sole()->kg_per_maund);

        $this->put(route('orders.update', $order), ['delivery_date' => self::TODAY, 'items' => [[...$line, 'kg_per_maund' => 45]]])->assertSessionHasErrors('items.0.kg_per_maund');
    }

    public function test_the_quick_sheet_uses_the_customers_kg_unless_it_is_changed_there(): void
    {
        $this->actingAs(User::factory()->create());
        $this->setSellingRates(self::TODAY);
        [$usual, $changed] = [
            Customer::factory()->create(['name' => 'A', 'broiler_kg_per_maund' => 37]),
            Customer::factory()->create(['name' => 'B', 'broiler_kg_per_maund' => 37]),
        ];

        $this->get(route('orders.quick'))->assertInertia(fn ($page) => $page->where('customers.0.kg_per_maund', 37));

        $items = [['poultry_type' => 'broiler', 'quantity' => 1, 'unit' => 'maund']];
        $this->post(route('orders.quick.store'), ['delivery_date' => self::TODAY, 'rows' => [
            ['customer_id' => $usual->id, 'items' => $items],
            ['customer_id' => $changed->id, 'items' => $items, 'kg_per_maund' => '39'],
        ]])->assertSessionHasNoErrors();

        $this->assertSame('37.00', $usual->orders()->sole()->items->first()->kg_per_maund);
        $this->assertSame('39.00', $changed->orders()->sole()->items->first()->kg_per_maund);
    }

    /** 20 maund bought; 10 go to a 37.5 kg customer and 10 to a 39 kg one: the vehicle is empty and the kg add up. */
    public function test_the_delivery_stock_bill_and_report_follow_it(): void
    {
        $user = User::factory()->role(UserRole::Driver)->create();
        $trip = Trip::factory()->create(['driver_id' => Driver::factory()->create(['user_id' => $user->id])->id, 'trip_date' => self::TODAY]);
        $this->setSellingRates(self::TODAY);
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);

        $pickup = $plans->addItem($plans->forDate(self::TODAY), Vendor::factory()->create(), PoultryType::Broiler, 800, 520, $trip);
        $plans->collect($pickup, 800, $user);

        $light = Customer::factory()->create(['broiler_kg_per_maund' => 37.5]);
        $heavy = Customer::factory()->create(['broiler_kg_per_maund' => 39]);
        $item = [['poultry_type' => PoultryType::Broiler, 'quantity' => 400, 'rate' => 560]];
        $first = $orders->create($light, self::TODAY, $item);
        $second = $orders->create($heavy, self::TODAY, $item);
        $orders->assign([$first, $second], $trip);

        Sanctum::actingAs($user);
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.deliveries.0.items.0.kg_per_maund', 37.5)
            ->assertJsonPath('data.deliveries.0.items.0.delivery_weight', 375)
            ->assertJsonPath('data.vehicle_stock.types.0.to_deliver_weight', 765);

        // Weighed on the customer's scale: 375 kg is all 10 maund, and all of it is billed.
        $this->postJson("/api/v1/driver/orders/{$first->id}/deliver", ['items' => [['id' => $first->items->first()->id, 'delivered_weight' => 375]]])
            ->assertOk()
            ->assertJsonPath('data.items.0.delivered_quantity', 400)
            ->assertJsonPath('data.total_amount', 224000);
        $this->postJson("/api/v1/driver/orders/{$second->id}/deliver", ['items' => [['id' => $second->items->first()->id, 'delivered_weight' => 390]]])
            ->assertOk()
            ->assertJsonPath('data.total_amount', 224000);

        $this->assertSame(0.0, app(StockService::class)->tripBalance($trip, PoultryType::Broiler));

        // 800 kg bought - 765 kg handed over = 35 kg.
        $this->getJson('/api/v1/driver/tasks')
            ->assertJsonPath('data.vehicle_stock.types.0.delivered_weight', 765)
            ->assertJsonPath('data.vehicle_stock.types.0.standard_loss', 35)
            ->assertJsonPath('data.vehicle_stock.types.0.on_vehicle', 0);

        $report = app(ReportService::class)->customerReport($light, self::TODAY, self::TODAY);
        $this->assertEquals(375, $report['types'][0]['weight']);

        // 37.5 kg found dead is one maund for this customer.
        $orders->reportDead($first->fresh(), [$first->items->first()->id => $first->items->first()->fromWeight(37.5)]);
        $this->assertSame('201600.00', $first->fresh()->total_amount);
    }

    public function test_kg_on_whatsapp_are_read_at_the_customers_own_weight(): void
    {
        $parser = app(OrderMessageParser::class);

        $this->assertSame(200.0, $parser->parse('ORDER BROILER 185 KG', 37)->items[0]['quantity']);
        $this->assertSame(200.0, $parser->parse('ORDER BROILER 190 KG')->items[0]['quantity']);
        $this->assertSame(200.0, $parser->parse('ORDER BROILER 5 MAUND', 37)->items[0]['quantity']);
    }
}
