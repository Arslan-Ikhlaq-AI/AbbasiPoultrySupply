<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\Unit;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Broiler is dealt in maund (40 kg) only; it is stored in kg and shown with the kg beside it. */
class BroilerInMaundTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->create());
    }

    public function test_quantities_and_rates_are_said_in_the_unit_people_deal_in(): void
    {
        $this->assertSame('0.25 maund (10 kg)', PoultryType::Broiler->format(10));
        $this->assertSame('37.5 maund (1,500 kg)', PoultryType::Broiler->format('1500.00'));
        $this->assertSame('-1 maund (-40 kg)', PoultryType::Broiler->format(-40));
        $this->assertSame('0 maund', PoultryType::Broiler->format(0));
        $this->assertSame('50 kg', PoultryType::Breeder->format(50));
        $this->assertSame('25 pcs', PoultryType::Layer->format(25));

        $this->assertSame('Rs 20,800/maund', PoultryType::Broiler->formatRate(520));
        $this->assertSame('Rs 410/kg', PoultryType::Breeder->formatRate(410));
        $this->assertSame('Rs 350.5/pc', PoultryType::Layer->formatRate(350.5));
    }

    /** Every whole rupee per maund must come back as it was typed, not Rs 0.20 off. */
    public function test_a_rate_per_maund_comes_back_exactly(): void
    {
        foreach (range(20800, 20840) as $perMaund) {
            $type = PoultryType::Broiler;
            $this->assertSame((float) $perMaund, $type->rateToTrade($type->rateToBase($perMaund, Unit::Maund)));
        }

        $vendor = Vendor::factory()->create();

        $this->post(route('rates.store'), [
            'vendor_id' => $vendor->id, 'rate_date' => today()->toDateString(),
            'poultry_type' => 'broiler', 'rate' => '20805', 'rate_unit' => 'maund',
        ])->assertSessionHasNoErrors();

        $this->assertSame('520.1250', DailyRate::sole()->rate);

        $this->post(route('bulk-purchases.store'), [
            'vendor_id' => $vendor->id, 'purchase_date' => today()->toDateString(),
            'poultry_type' => 'broiler', 'quantity' => '10', 'unit' => 'maund', 'rate' => '20805', 'rate_unit' => 'maund',
        ])->assertSessionHasNoErrors();

        // 10 maund x Rs 20,805
        $this->assertSame('208050.00', Purchase::sole()->amount);
    }

    public function test_an_order_of_a_quarter_maund_is_billed_per_maund(): void
    {
        $this->post(route('selling-rates.store'), [
            'rate_date' => today()->toDateString(),
            'rates' => ['broiler' => '560.125'], // Rs 22,405 per maund, as the page sends it
        ])->assertSessionHasNoErrors();

        $this->assertSame('560.1250', SellingRate::sole()->rate);

        $this->post(route('orders.store'), [
            'customer_id' => Customer::factory()->create()->id,
            'delivery_date' => today()->toDateString(),
            'items' => [['poultry_type' => 'broiler', 'quantity' => '0.25', 'unit' => 'maund', 'rate' => '', 'discount' => '']],
        ])->assertSessionHasNoErrors();

        $order = Order::sole();
        $this->assertSame('10.00', $order->items->sole()->quantity);

        app(OrderService::class)->deliver($order);
        $this->assertSame('5601.25', $order->fresh()->total_amount);
    }

    public function test_the_warehouse_count_is_typed_in_maund(): void
    {
        $this->post(route('warehouse.adjustments.store'), [
            'poultry_type' => 'broiler', 'counted' => '24.5', 'unit' => 'maund', 'reason' => 'Morning count',
        ])->assertSessionHasNoErrors();

        $this->assertSame(980.0, app(StockService::class)->balances()['broiler']['warehouse']);

        $this->post(route('warehouse.adjustments.store'), [
            'poultry_type' => 'breeder', 'counted' => '5', 'unit' => 'maund', 'reason' => 'Morning count',
        ])->assertSessionHasErrors('unit');
    }

    public function test_stock_corrections_can_be_typed_in_kg(): void
    {
        $stock = app(StockService::class);

        // In the warehouse a maund is 40 kg.
        $this->post(route('warehouse.adjustments.store'), [
            'poultry_type' => 'broiler', 'counted' => '392', 'unit' => 'kg', 'reason' => 'Morning count',
        ])->assertSessionHasNoErrors();
        $this->assertSame(392.0, $stock->warehouseBalance(PoultryType::Broiler));

        $this->post(route('warehouse.losses.store'), [
            'poultry_type' => 'broiler', 'quantity' => '8', 'unit' => 'kg', 'reason' => 'Weight loss',
        ])->assertSessionHasNoErrors();
        $this->assertSame(384.0, $stock->warehouseBalance(PoultryType::Broiler));

        // Off a vehicle it is 38 kg: 30 kg given and 8 kg missing make one maund.
        $trip = Trip::factory()->create();
        $stock->load(PoultryType::Broiler, 80, $trip);

        $this->post(route('warehouse.losses.store'), [
            'poultry_type' => 'broiler', 'weight' => '8', 'reason' => 'Weight loss', 'trip_id' => $trip->id,
        ])->assertSessionHasNoErrors();
        $this->assertSame(71.58, $stock->tripBalance($trip, PoultryType::Broiler));

        $this->post(route('warehouse.returns.store'), [
            'poultry_type' => 'broiler', 'weight' => '30', 'trip_id' => $trip->id,
        ])->assertSessionHasNoErrors();
        $this->assertSame(40.0, $stock->tripBalance($trip, PoultryType::Broiler));

        $this->post(route('warehouse.returns.store'), ['poultry_type' => 'broiler'])->assertSessionHasErrors('quantity');
    }

    public function test_a_broiler_discount_per_kg_is_kept_per_maund(): void
    {
        $this->post(route('customers.store'), [
            'name' => 'Grill House', 'phone' => '0300 1234567', 'broiler_discount' => '2', 'broiler_discount_unit' => 'kg',
        ])->assertSessionHasNoErrors();

        $this->assertSame(['amount' => 80.0, 'unit' => 'maund', 'per_base' => 2.0], Customer::sole()->discounts()['broiler']);
    }

    public function test_old_discounts_per_kg_are_moved_to_per_maund(): void
    {
        $customer = Customer::factory()->create(['breeder_discount' => 2, 'breeder_discount_unit' => 'kg']);
        DB::table('customers')->update(['broiler_discount' => 1.25, 'broiler_discount_unit' => 'kg']);

        (require database_path('migrations/2026_12_17_000003_deal_broiler_in_maund.php'))->up();

        $discounts = $customer->fresh()->discounts();
        $this->assertSame(['amount' => 50.0, 'unit' => 'maund', 'per_base' => 1.25], $discounts['broiler']);
        $this->assertSame(['amount' => 2.0, 'unit' => 'kg', 'per_base' => 2.0], $discounts['breeder']);
    }

    public function test_the_stock_file_is_in_maund(): void
    {
        app(StockService::class)->adjustTo(PoultryType::Broiler, 1000, 'Opening count');

        $csv = $this->get(route('warehouse.daily-export'))->streamedContent();

        $this->assertStringContainsString('BROILER (maund)', $csv);
        $this->assertStringContainsString('BREEDER (kg)', $csv);
        $this->assertMatchesRegularExpression('/TOTAL,0,0,0,0,0,25,25,0,0/', $csv);

        $this->assertStringContainsString('Broiler,maund,0,0,0,0,0,25,25', $this->get(route('warehouse.report-export'))->streamedContent());
    }
}
