<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\UserRole;
use App\Models\ActivityLog;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\PurchasePlan;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchaseService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The two stock reports, bulk purchases that arrive short, and skipping or
 * adding warehouse stock in the purchase plan.
 */
class StockReportTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Vendor $vendor;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->vendor = Vendor::factory()->create(['name' => 'Kamran Farms']);
        $this->actingAs($this->user);
    }

    private function day(int $daysAgo): string
    {
        return today()->subDays($daysAgo)->toDateString();
    }

    public function test_the_daily_report_shows_what_came_in_and_went_out_each_day(): void
    {
        $stock = app(StockService::class);
        $purchases = app(PurchaseService::class);

        // Before the report starts: 100 kg already in the warehouse.
        $purchases->stock($this->vendor, PoultryType::Broiler, 100, 500, $this->day(20));
        // 3 days ago: bought 1000 kg, 40 kg died on the way.
        $purchases->stock($this->vendor, PoultryType::Broiler, 1000, 500, $this->day(3), received: 960);
        // 2 days ago: 30 kg lost in the warehouse, 15 kg came back from a driver.
        $stock->loss(PoultryType::Broiler, 30, 'Dead birds: heat', date: $this->day(2));
        $stock->returnToWarehouse(PoultryType::Broiler, 15, date: $this->day(2));
        // Today: counted 1000 kg (the app says 1045).
        $stock->adjustTo(PoultryType::Broiler, 1000, 'Morning count', $this->user);
        // Other types do not mix in.
        $stock->returnToWarehouse(PoultryType::Breeder, 50);

        $this->get(route('warehouse.daily'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('warehouse/daily')
                ->where('type', 'broiler')
                ->where('from', $this->day(9))
                ->where('to', $this->day(0))
                ->has('report.days', 10)
                ->where('report.opening', 100)
                ->where('report.closing', 1000)
                // Newest first: today, with the correction.
                ->where('report.days.0.date', $this->day(0))
                ->where('report.days.0.opening', 1045)
                ->where('report.days.0.corrected', -45)
                ->where('report.days.0.closing', 1000)
                ->where('report.days.2.lost', 30)
                ->where('report.days.2.returned', 15)
                ->where('report.days.3.bought', 1000)
                ->where('report.days.3.lost', 40)
                ->where('report.days.3.closing', 1060)
                ->where('report.days.9.entries', 0)
                ->where('report.totals.bought', 1000)
                ->where('report.totals.lost', 70)
                ->where('details', []));

        // Open a day: every entry behind its figures.
        $this->get(route('warehouse.daily', ['day' => $this->day(3)]))
            ->assertInertia(fn ($page) => $page
                ->where('day', $this->day(3))
                ->has('details', 2)
                ->where('details.0.type', 'stocked')
                ->where('details.1.type', 'loss')
                ->where('details.1.reason', 'Short on arrival'));

        // Another type, and more days.
        $this->get(route('warehouse.daily', ['type' => 'breeder', 'from' => $this->day(29), 'to' => $this->day(0)]))
            ->assertInertia(fn ($page) => $page
                ->where('type', 'breeder')
                ->has('report.days', 30)
                ->where('report.closing', 50));

        $this->get(route('warehouse.daily-export'))
            ->assertOk()
            ->assertHeader('content-type', 'text/csv; charset=UTF-8');
    }

    public function test_the_overall_report_explains_losses_and_corrections(): void
    {
        $stock = app(StockService::class);
        $purchases = app(PurchaseService::class);

        $purchases->stock($this->vendor, PoultryType::Broiler, 1000, 500, $this->day(1), received: 980);
        $stock->loss(PoultryType::Broiler, 10, 'Dead birds', by: $this->user);
        $stock->loss(PoultryType::Broiler, 5, 'Weight loss: hot day', by: $this->user);
        $stock->loss(PoultryType::Layer, 3, 'Something else', by: $this->user);
        $stock->adjustTo(PoultryType::Broiler, 950, 'Counted the shed', $this->user);

        // A driver collected, delivered, and lost some on the road.
        $trip = Trip::factory()->create();
        $order = Order::factory()->withItem(PoultryType::Broiler, 50)->create(['trip_id' => $trip->id]);
        app(OrderService::class)->deliver($order);
        $stock->loss(PoultryType::Broiler, 2, 'Missing', $trip);

        $this->get(route('warehouse.report'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('warehouse/report')
                ->where('report.types.0.poultry_type', 'broiler')
                ->where('report.types.0.bought', 1000)
                ->where('report.types.0.lost', 35)
                ->where('report.types.0.corrected', -15)
                ->where('report.types.0.closing', 950)
                ->where('report.types.0.delivered', 50)
                ->where('report.types.0.lost_on_vehicles', 2)
                ->where('report.types.0.lost_total', 37)
                ->where('report.types.0.loss_value', 18500)
                ->where('report.types.0.bulk.received', 980)
                ->where('report.types.0.now.warehouse', 950)
                ->where('report.reasons.0.reason', 'Dead birds')
                ->where('report.reasons.0.types.broiler', 10)
                ->where('report.reasons.1.reason', 'Weight loss')
                ->where('report.reasons.2.reason', 'Missing')
                ->where('report.reasons.3.reason', 'Short on arrival')
                ->where('report.reasons.3.types.broiler', 20)
                ->where('report.reasons.4.reason', 'Other')
                ->where('report.reasons.4.types.layer', 3)
                ->where('report.losses_count', 5)
                ->where('report.corrections_count', 1)
                ->where('report.corrections.0.reason', 'Counted the shed')
                ->where('report.corrections.0.created_by.name', $this->user->name)
                ->where('report.vendors.0.name', 'Kamran Farms')
                ->where('report.vendors.0.types.0.short', 20));

        $this->get(route('warehouse.report-export'))
            ->assertOk()
            ->assertHeader('content-type', 'text/csv; charset=UTF-8');
    }

    public function test_a_bulk_purchase_can_arrive_short_and_be_corrected_later(): void
    {
        $stock = app(StockService::class);

        // 25 maund bought, 24 maund arrived: paid for 1000 kg, 960 kg in stock.
        $this->post(route('bulk-purchases.store'), [
            'vendor_id' => $this->vendor->id, 'purchase_date' => today()->toDateString(),
            'poultry_type' => 'broiler', 'quantity' => 25, 'unit' => 'maund',
            'received_quantity' => 24, 'received_unit' => 'maund',
            'rate' => 20000, 'rate_unit' => 'maund',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $purchase = Purchase::sole();
        $this->assertSame('1000.00', $purchase->quantity);
        $this->assertSame('960.00', $purchase->received_quantity);
        $this->assertSame('500000.00', $purchase->amount);
        $this->assertSame(960.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(1, StockMovement::where('type', StockMovementType::Loss)->where('purchase_id', $purchase->id)->count());

        // Arrived cannot be more than bought, whatever unit each was typed in.
        $this->post(route('bulk-purchases.store'), [
            'vendor_id' => $this->vendor->id, 'purchase_date' => today()->toDateString(),
            'poultry_type' => 'broiler', 'quantity' => 1000, 'unit' => 'kg',
            'received_quantity' => 26, 'received_unit' => 'maund', 'rate' => 500,
        ])->assertSessionHasErrors('received_quantity');

        // Fix it: really 990 kg arrived, at a different rate, another day.
        $this->put(route('bulk-purchases.update', $purchase), [
            'vendor_id' => $this->vendor->id, 'purchase_date' => $this->day(1),
            'poultry_type' => 'broiler', 'quantity' => 1000, 'received_quantity' => 990, 'rate' => 510,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $purchase->refresh();
        $this->assertSame('510000.00', $purchase->amount);
        $this->assertSame(990.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame($this->day(1), substr((string) $purchase->purchase_date, 0, 10));
        $this->assertSame(1, ActivityLog::where('action', 'purchase.updated')->count());

        // Everything arrived after all: the arrival loss goes away.
        $this->put(route('bulk-purchases.update', $purchase), [
            'vendor_id' => $this->vendor->id, 'purchase_date' => $this->day(1),
            'poultry_type' => 'broiler', 'quantity' => 1000, 'rate' => 510,
        ]);
        $this->assertNull($purchase->fresh()->received_quantity);
        $this->assertSame(1000.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(0, StockMovement::where('type', StockMovementType::Loss)->count());

        // The list filters by type and vendor and totals what arrived short.
        $this->get(route('bulk-purchases.index', ['type' => 'breeder']))
            ->assertInertia(fn ($page) => $page->where('totals.purchases', 0)->has('purchases', 0));
        $this->get(route('bulk-purchases.index', ['vendor' => $this->vendor->id]))
            ->assertInertia(fn ($page) => $page
                ->where('totals.purchases', 1)
                ->where('totals.types.0.bought', 1000)
                ->where('purchases.0.received', 1000)
                ->where('purchases.0.short', 0));

        // Removing it takes the stock back out.
        $this->delete(route('bulk-purchases.destroy', $purchase))->assertRedirect();
        $this->assertSame(0.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(0, StockMovement::count());
    }

    public function test_a_loss_can_be_put_on_the_day_it_happened(): void
    {
        $this->from(route('warehouse.daily'))
            ->post(route('warehouse.losses.store'), [
                'poultry_type' => 'layer', 'quantity' => 12, 'reason' => 'Dead birds', 'movement_date' => $this->day(4),
            ])
            ->assertRedirect(route('warehouse.daily'));

        $this->assertSame($this->day(4), substr((string) StockMovement::sole()->movement_date, 0, 10));

        $this->post(route('warehouse.losses.store'), [
            'poultry_type' => 'layer', 'quantity' => 12, 'reason' => 'Dead birds', 'movement_date' => $this->day(60),
        ])->assertSessionHasErrors('movement_date');

        $this->post(route('warehouse.losses.store'), [
            'poultry_type' => 'layer', 'quantity' => 12, 'reason' => 'Dead birds', 'movement_date' => today()->addDay()->toDateString(),
        ])->assertSessionHasErrors('movement_date');
    }

    public function test_the_plan_can_skip_warehouse_stock_or_buy_extra_for_it(): void
    {
        $date = today()->toDateString();
        app(StockService::class)->returnToWarehouse(PoultryType::Broiler, 300);
        Order::factory()->withItem(PoultryType::Broiler, 500)->create(['delivery_date' => $date]);
        $plan = PurchasePlan::create(['plan_date' => $date]);

        $need = fn () => collect($this->get(route('purchase-plan.index', ['date' => $date]))->inertiaProps('needs'))
            ->firstWhere('poultry_type', 'broiler');

        // By default the warehouse covers what it can.
        $this->assertSame('auto', $need()['stock_mode']);
        $this->assertEquals(300, $need()['from_stock']);

        // Skip it: buy all 500 fresh.
        $this->post(route('purchase-plan.stock', $plan), ['poultry_type' => 'broiler', 'mode' => 'skip'])
            ->assertRedirect(route('purchase-plan.index', ['date' => $date]));
        $this->assertEquals(0, $need()['from_stock']);

        // Use 2 maund (80 kg) of it and buy 100 kg extra for the warehouse.
        $this->post(route('purchase-plan.stock', $plan), [
            'poultry_type' => 'broiler', 'mode' => 'custom', 'use' => 2, 'use_unit' => 'maund', 'extra' => 100, 'extra_unit' => 'kg',
        ])->assertSessionHasNoErrors();
        $this->assertEquals(80, $need()['from_stock']);
        $this->assertEquals(100, $need()['for_stock']);

        // More than the warehouse has is capped at what is there.
        $this->post(route('purchase-plan.stock', $plan), ['poultry_type' => 'broiler', 'mode' => 'custom', 'use' => 900]);
        $this->assertEquals(300, $need()['from_stock']);

        // Other types keep the default.
        $this->assertSame('auto', $plan->fresh()->stockOption(PoultryType::Layer)['mode']);

        $this->post(route('purchase-plan.stock', $plan), ['poultry_type' => 'broiler', 'mode' => 'custom'])->assertSessionHasErrors('use');
        $this->post(route('purchase-plan.stock', $plan), ['poultry_type' => 'broiler', 'mode' => 'never'])->assertSessionHasErrors('mode');
        $this->assertSame(3, ActivityLog::where('action', 'plan.stock')->count());
    }

    public function test_drivers_are_sent_to_their_own_screen(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create());

        $this->get(route('warehouse.daily'))->assertRedirect(route('driver.index'));
        $this->get(route('warehouse.report'))->assertRedirect(route('driver.index'));
    }
}
