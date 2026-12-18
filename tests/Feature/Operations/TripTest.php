<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\SettlementKind;
use App\Enums\StockMovementType;
use App\Models\Customer;
use App\Models\DaySettlement;
use App\Models\Driver;
use App\Models\Order;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Services\OrderService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * A trip is one vehicle on one day with every driver who takes it out. The
 * drivers keep their own work (and the app shows each only theirs), but the
 * office sees and settles the trip as one.
 */
class TripTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Trip $arslan;

    private Trip $asnath;

    private Trip $bilal;

    /**
     * Trip 1: LEA-1 with Arslan then Asnath. Trip 2: LEB-2 with Bilal.
     * The warehouse has 500 kg of broiler.
     */
    private function day(): void
    {
        $this->travelTo('2026-12-09 09:00');
        $this->user = User::factory()->create();
        $this->actingAs($this->user);
        $this->setSellingRates('2026-12-09');

        $one = Vehicle::factory()->create(['plate_number' => 'LEA-1']);
        $two = Vehicle::factory()->create(['plate_number' => 'LEB-2']);

        foreach ([['Arslan', $one], ['Asnath', $one], ['Bilal', $two]] as [$name, $vehicle]) {
            $driver = Driver::factory()->create(['name' => $name]);
            $this->post(route('assignments.store'), ['trip_date' => '2026-12-09', 'driver_id' => $driver->id, 'vehicle_id' => $vehicle->id])->assertSessionHasNoErrors();
        }

        [$this->arslan, $this->asnath, $this->bilal] = Trip::query()->orderBy('id')->get()->all();

        app(StockService::class)->returnToWarehouse(PoultryType::Broiler, 500, date: '2026-12-08');
    }

    private function order(Trip $trip, float $quantity): Order
    {
        $orders = app(OrderService::class);
        $order = $orders->create(Customer::factory()->create(), '2026-12-09', [['poultry_type' => PoultryType::Broiler, 'quantity' => $quantity, 'rate' => 560]]);
        $orders->assign([$order], $trip);

        return $order->fresh();
    }

    public function test_the_assignments_page_numbers_the_trips_and_shows_the_warehouse(): void
    {
        $this->day();

        $this->get(route('assignments.index', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('assignments/index')
                ->where('trips.0.trip_number', 1)
                ->where('trips.1.trip_number', 1)
                ->where('trips.2.trip_number', 2)
                ->where('warehouse.broiler', 500)
            );
    }

    public function test_birds_from_the_warehouse_are_loaded_onto_a_trip_and_can_be_taken_back(): void
    {
        $this->day();
        $stock = app(StockService::class);

        $this->post(route('assignments.load', $this->arslan), ['poultry_type' => 'broiler', 'quantity' => 200])->assertSessionHasNoErrors();

        $this->assertSame(300.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(200.0, $stock->tripBalance($this->arslan, PoultryType::Broiler));
        $load = StockMovement::where('type', StockMovementType::Loaded)->sole();
        $this->assertStringStartsWith('2026-12-09', (string) $load->movement_date);

        $this->get(route('assignments.index', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('trips.0.loads.0.quantity', 200)
                ->where('warehouse.broiler', 300)
            );

        // Not more than the warehouse has (refused with an error toast).
        $this->post(route('assignments.load', $this->arslan), ['poultry_type' => 'broiler', 'quantity' => 301])->assertRedirect();
        $this->assertSame(1, StockMovement::where('type', StockMovementType::Loaded)->count());
        $this->assertSame(300.0, $stock->warehouseBalance(PoultryType::Broiler));

        // Entered by mistake: back to the warehouse.
        $this->delete(route('assignments.unload', [$this->arslan, $load]))->assertSessionHasNoErrors();
        $this->assertSame(500.0, $stock->warehouseBalance(PoultryType::Broiler));
        $this->assertSame(0, StockMovement::where('type', StockMovementType::Loaded)->count());
    }

    public function test_a_load_cannot_be_taken_back_once_the_birds_were_delivered(): void
    {
        $this->day();

        $this->post(route('assignments.load', $this->arslan), ['poultry_type' => 'broiler', 'quantity' => 100])->assertSessionHasNoErrors();
        $load = StockMovement::where('type', StockMovementType::Loaded)->sole();
        app(OrderService::class)->deliver($this->order($this->arslan, 60), [], 0);

        $this->delete(route('assignments.unload', [$this->arslan, $load]))->assertRedirect();
        $this->assertNotNull($load->fresh());
    }

    public function test_a_trip_is_deleted_only_while_nothing_was_done_on_it(): void
    {
        $this->day();

        $this->post(route('assignments.load', $this->arslan), ['poultry_type' => 'broiler', 'quantity' => 100])->assertSessionHasNoErrors();

        // Stock is on the vehicle: refused with an error toast, and the trip stays.
        $this->from(route('trips.index'))
            ->delete(route('assignments.destroy', $this->arslan))
            ->assertRedirect(route('trips.index'))
            ->assertInertiaFlash('toast.type', 'error');
        $this->assertNotNull($this->arslan->fresh());

        // Nothing loaded, collected or delivered: gone, and back on the page it was deleted from.
        $this->from(route('trips.index'))
            ->delete(route('assignments.destroy', $this->bilal))
            ->assertRedirect(route('trips.index'));
        $this->assertNull($this->bilal->fresh());
    }

    public function test_the_driver_settlement_puts_both_drivers_of_a_vehicle_on_one_trip(): void
    {
        $this->day();
        $orders = app(OrderService::class);

        $this->post(route('assignments.load', $this->arslan), ['poultry_type' => 'broiler', 'quantity' => 300])->assertSessionHasNoErrors();
        $orders->deliver($this->order($this->arslan, 100), [], 56000);
        $later = $this->order($this->arslan, 150);

        // Arslan hands the vehicle, what is on it and the open order to Asnath.
        $this->post(route('assignments.handover', $this->arslan), ['move_open_work' => true])->assertSessionHasNoErrors();
        $orders->deliver($later->fresh(), [], 0);
        $this->order($this->bilal, 50);

        $this->travelTo('2026-12-09 20:00');
        $this->get(route('settlements.drivers', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->has('report.drivers', 3)
                ->has('report.trips', 2)
                ->where('report.trips.0.number', 1)
                ->where('report.trips.0.vehicle.plate_number', 'LEA-1')
                ->where('report.trips.0.drivers.0.name', 'Arslan')
                ->where('report.trips.0.drivers.1.name', 'Asnath')
                ->has('report.trips.0.deliveries', 2)
                ->where('report.trips.0.deliveries.0.driver', 'Arslan')
                ->where('report.trips.0.deliveries.1.driver', 'Asnath')
                // 300 kg put on, 250 kg delivered, 50 kg still on the vehicle; the hand-over is not counted twice.
                ->where('report.trips.0.stock.0.loaded', 300)
                ->where('report.trips.0.stock.0.total', 300)
                ->where('report.trips.0.stock.0.delivered', 250)
                ->where('report.trips.0.stock.0.left', 50)
                ->where('report.trips.0.totals.sales', 140000)
                ->where('report.trips.0.totals.received', 56000)
                ->where('report.trips.1.number', 2)
                ->where('report.trips.1.drivers.0.name', 'Bilal')
            );
    }

    public function test_a_day_settled_before_trips_existed_still_shows_its_trips(): void
    {
        $this->day();
        $this->travelTo('2026-12-09 20:00');
        $this->order($this->arslan, 100);

        $this->post(route('settlements.settle', 'driver'), ['date' => '2026-12-09'])->assertSessionHasNoErrors();

        // An old saved copy: drivers only, without their date.
        $settlement = DaySettlement::for(SettlementKind::Driver, '2026-12-09');
        $snapshot = $settlement->snapshot;
        unset($snapshot['trips']);
        $snapshot['drivers'] = array_map(function (array $d) {
            unset($d['date']);

            return $d;
        }, $snapshot['drivers']);
        $settlement->update(['snapshot' => $snapshot]);

        $this->get(route('settlements.drivers', ['date' => '2026-12-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->has('report.trips', 2)
                ->where('report.trips.0.date', '2026-12-09')
                ->has('report.trips.0.drivers', 2)
            );
    }

    public function test_the_trips_page_lists_the_trips_of_the_chosen_days(): void
    {
        $this->day();
        $tomorrow = Driver::factory()->create();
        $this->post(route('assignments.store'), ['trip_date' => '2026-12-10', 'driver_id' => $tomorrow->id, 'vehicle_id' => $this->bilal->vehicle_id])->assertSessionHasNoErrors();

        // Today by default.
        $this->get(route('settlements.trips'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('settlements/trips')
                ->where('filters.from', '2026-12-09')
                ->where('filters.to', '2026-12-09')
                ->has('trips', 2)
            );

        // Tomorrow's planned trip.
        $this->get(route('settlements.trips', ['from' => '2026-12-10', 'to' => '2026-12-10']))
            ->assertInertia(fn (Assert $page) => $page->has('trips', 1)->where('trips.0.number', 1));

        // Both days, newest first.
        $this->get(route('settlements.trips', ['from' => '2026-12-09', 'to' => '2026-12-10']))
            ->assertInertia(fn (Assert $page) => $page
                ->has('trips', 3)
                ->where('trips.0.date', '2026-12-10')
                ->where('trips.1.date', '2026-12-09')
                ->where('trips.1.number', 1)
            );
    }
}
