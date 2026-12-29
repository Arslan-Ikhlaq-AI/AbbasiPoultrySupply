<?php

namespace Tests\Feature\Operations;

use App\Enums\OrderStatus;
use App\Enums\PickupStatus;
use App\Enums\PlanStatus;
use App\Enums\PoultryType;
use App\Enums\TripStatus;
use App\Enums\UserRole;
use App\Models\ActivityLog;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Purchase;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\SellingRate;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\OrderService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * The forms and buttons of the web app.
 */
class WebActionsTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->actingAs($this->user);
    }

    public function test_rates_are_entered_per_type_and_vendors_chosen_for_the_day(): void
    {
        $vendor = Vendor::factory()->create();
        $today = today()->toDateString();

        $this->post(route('rates.store'), ['vendor_id' => $vendor->id, 'rate_date' => $today, 'poultry_type' => 'broiler', 'rate' => 20800, 'rate_unit' => 'maund'])
            ->assertRedirect(route('rates.index', ['date' => $today]));
        $this->post(route('rates.store'), ['vendor_id' => $vendor->id, 'rate_date' => $today, 'poultry_type' => 'breeder', 'rate' => 410])
            ->assertRedirect(route('rates.index', ['date' => $today, 'type' => 'breeder']));

        $this->assertSame('520.0000', DailyRate::where('poultry_type', PoultryType::Broiler)->sole()->rate);
        $this->assertSame(2, DailyRate::count());

        $rate = DailyRate::where('poultry_type', PoultryType::Breeder)->sole();
        $this->post(route('rates.select', $rate))->assertRedirect();
        $this->assertTrue($rate->fresh()->is_selected);
        $this->post(route('rates.select', $rate), ['selected' => false]);
        $this->assertFalse($rate->fresh()->is_selected);

        $this->get(route('rates.index', ['type' => 'breeder']))
            ->assertInertia(fn ($page) => $page->where('type', 'breeder')->has('rates', 1)->where('typeCounts.broiler', 1));
    }

    public function test_the_purchase_plan_is_built_given_to_a_driver_and_collected(): void
    {
        $today = today()->toDateString();
        $vendor = Vendor::factory()->create();
        DailyRate::factory()->for($vendor)->create(['rate_date' => $today, 'rate' => 520]);
        $trip = Trip::factory()->create();

        $this->post(route('purchase-plan.items.store'), [
            'plan_date' => $today, 'vendor_id' => $vendor->id, 'poultry_type' => 'broiler', 'quantity' => 10, 'unit' => 'maund',
        ])->assertRedirect(route('purchase-plan.index', ['date' => $today]));

        $item = PurchasePlanItem::sole();
        $this->assertSame('400.00', $item->quantity);
        $this->assertSame('520.0000', $item->rate);

        $this->put(route('purchase-plan.items.update', $item), ['poultry_type' => 'broiler', 'quantity' => 450, 'rate' => 518])->assertRedirect();
        $this->assertSame('450.00', $item->fresh()->quantity);

        // No driver yet: nothing is on a phone.
        $plan = PurchasePlan::sole();
        $this->assertNull($item->fresh()->sent_at);
        $this->assertNull($plan->sent_at);
        $this->assertSame(PlanStatus::Draft, $plan->status);

        // Giving it to a driver sends it: no confirm, no send button.
        $this->post(route('purchase-plan.items.assign', $item), ['trip_id' => $trip->id])->assertRedirect();
        $this->assertNotNull($item->fresh()->sent_at);
        $this->assertNotNull($plan->fresh()->sent_at);
        $this->assertSame(PlanStatus::Confirmed, $plan->fresh()->status);
        $this->assertSame(TripStatus::Dispatched, $trip->fresh()->status);

        $this->post(route('purchase-plan.items.collect', $item), ['poultry_type' => 'broiler', 'quantity' => 445])->assertRedirect();
        $this->assertSame(PickupStatus::Collected, $item->fresh()->status);
        $this->assertSame('230510.00', Purchase::sole()->amount);

        $this->post(route('purchase-plan.items.undo', $item))->assertRedirect();
        $this->assertSame(0, Purchase::count());

        $this->delete(route('purchase-plan.items.destroy', $item))->assertRedirect();
        $this->assertSame(0, PurchasePlanItem::count());
    }

    public function test_a_pickup_goes_to_the_driver_as_soon_as_it_has_a_driver_and_a_rate(): void
    {
        $trip = Trip::factory()->create();
        $other = Trip::factory()->create();
        $first = PurchasePlanItem::factory()->create();

        $this->post(route('purchase-plan.items.assign', $first), ['trip_id' => $trip->id]);
        $sentAt = $first->fresh()->sent_at;
        $this->assertNotNull($sentAt);

        // A vendor without a rate waits, even with a driver.
        $this->travel(5)->minutes();
        $late = PurchasePlanItem::factory()->create(['rate' => null]);
        $this->post(route('purchase-plan.items.assign', $late), ['trip_id' => $trip->id]);
        $this->assertNull($late->fresh()->sent_at, 'Not sent without a rate');

        // The rate is typed in: it goes out by itself.
        $this->put(route('purchase-plan.items.update', $late), ['poultry_type' => 'broiler', 'quantity' => 100, 'rate' => 500]);
        $this->assertNotNull($late->fresh()->sent_at);
        $this->assertEquals($sentAt, $first->fresh()->sent_at, 'Already sent pickups keep their time');

        // Moved to another driver: on that driver's phone from now.
        $before = $late->fresh()->sent_at;
        $this->travel(5)->minutes();
        $this->post(route('purchase-plan.items.assign', $late), ['trip_id' => $other->id]);
        $this->assertSame($other->id, $late->fresh()->trip_id);
        $this->assertTrue($late->fresh()->sent_at->greaterThan($before));

        // Taken back from the driver: off the phone.
        $this->post(route('purchase-plan.items.assign', $late), ['trip_id' => null]);
        $this->assertNull($late->fresh()->trip_id);
        $this->assertNull($late->fresh()->sent_at);
        $this->assertNotNull($first->fresh()->sent_at);
    }

    public function test_the_confirm_and_send_buttons_are_gone(): void
    {
        foreach (['purchase-plan.confirm', 'purchase-plan.reopen', 'purchase-plan.send', 'orders.send', 'assignments.send'] as $name) {
            $this->assertFalse(Route::has($name), "{$name} should not exist any more");
        }
    }

    public function test_a_collected_amount_can_be_corrected_and_shows_who_entered_it(): void
    {
        $item = PurchasePlanItem::factory()->create(['quantity' => 400, 'rate' => 500]);

        $this->post(route('purchase-plan.items.collect', $item), ['poultry_type' => 'broiler', 'quantity' => 390])->assertRedirect();
        $this->post(route('purchase-plan.items.collect', $item), ['poultry_type' => 'broiler', 'quantity' => 395])->assertRedirect();

        $this->assertSame('395.00', $item->fresh()->collected_quantity);
        $this->assertSame(1, Purchase::count());
        $this->assertSame('197500.00', Purchase::sole()->amount);

        $this->get(route('purchase-plan.index'))->assertInertia(fn ($page) => $page
            ->where('plan.items.0.collected_quantity', 395)
            ->where('plan.items.0.collected_by', $this->user->name)
            // The shortfall counts: the plan is short by what was not collected.
            ->where('needs.0.planned', 395)
        );
    }

    public function test_many_pickups_are_given_to_one_driver_at_once(): void
    {
        $first = Trip::factory()->create();
        $second = Trip::factory()->create();
        [$a, $b, $c] = PurchasePlanItem::factory()->count(3)->create();
        $a->update(['trip_id' => $second->id]);
        $collected = PurchasePlanItem::factory()->create(['status' => PickupStatus::Collected]);
        $plan = PurchasePlan::sole();

        // Without ids: only the pickups that have no driver yet.
        $this->post(route('purchase-plan.assign', $plan), ['trip_id' => $first->id])->assertRedirect();
        $this->assertSame($second->id, $a->fresh()->trip_id);
        $this->assertSame($first->id, $b->fresh()->trip_id);
        $this->assertSame($first->id, $c->fresh()->trip_id);
        $this->assertNull($collected->fresh()->trip_id);

        // With ids: exactly those, even when they already had a driver.
        $this->post(route('purchase-plan.assign', $plan), ['trip_id' => $second->id, 'item_ids' => [$b->id, $collected->id]])->assertRedirect();
        $this->assertSame($second->id, $b->fresh()->trip_id);
        $this->assertSame($first->id, $c->fresh()->trip_id);
        $this->assertNull($collected->fresh()->trip_id);

        // A driver from another day is refused.
        $otherDay = Trip::factory()->create(['trip_date' => today()->addDay()->toDateString()]);
        $this->post(route('purchase-plan.assign', $plan), ['trip_id' => $otherDay->id]);
        $this->assertNotSame($otherDay->id, $c->fresh()->trip_id);
    }

    public function test_an_order_is_created_given_to_a_driver_delivered_and_corrected(): void
    {
        $today = today()->toDateString();
        $customer = Customer::factory()->create();
        $trip = Trip::factory()->create();

        $this->post(route('orders.selling-rate'), ['rate_date' => $today, 'poultry_type' => 'broiler', 'rate' => 560])->assertRedirect();
        $this->post(route('orders.selling-rate'), ['rate_date' => $today, 'poultry_type' => 'breeder', 'rate' => 450])->assertRedirect();
        $this->assertSame(560.0, SellingRate::rateFor(PoultryType::Broiler, $today));

        $this->post(route('orders.store'), [
            'customer_id' => $customer->id,
            'delivery_date' => $today,
            'note' => 'Before 9am',
            'items' => [
                ['poultry_type' => 'broiler', 'quantity' => '5', 'unit' => 'maund', 'rate' => ''],
                ['poultry_type' => 'breeder', 'quantity' => '40', 'unit' => 'kg', 'rate' => '450'],
            ],
        ])->assertRedirect(route('orders.index', ['date' => $today]));

        $order = Order::sole();
        $this->assertSame($this->user->id, $order->created_by);
        $this->assertSame(['200.00', '40.00'], $order->items->pluck('quantity')->all());
        $this->assertSame(['560.0000', '450.0000'], $order->items->pluck('rate')->all());

        // Giving it to a driver puts it on their phone.
        $this->assertNull($order->sent_at);
        $this->post(route('orders.assign'), ['order_ids' => [$order->id], 'trip_id' => $trip->id])->assertRedirect();
        $this->assertNotNull($order->fresh()->sent_at);
        $this->assertSame(TripStatus::Dispatched, $trip->fresh()->status);

        $this->post(route('orders.start', $order))->assertRedirect();
        $this->assertSame(OrderStatus::InTransit, $order->fresh()->status);

        [$broiler, $breeder] = $order->items->all();
        $this->post(route('orders.deliver', $order), [
            'items' => [
                ['id' => $broiler->id, 'delivered_quantity' => '198.5', 'unit' => 'kg'],
                ['id' => $breeder->id, 'delivered_quantity' => '40', 'unit' => 'kg'],
            ],
            'amount_collected' => '50000',
            'method' => 'cash',
        ])->assertRedirect();

        $order->refresh();
        $this->assertSame(OrderStatus::Delivered, $order->status);
        $this->assertSame('129160.00', $order->total_amount); // 198.5 x 560 + 40 x 450
        $this->assertSame(79160.0, $order->outstanding());

        // The office corrects the broiler rate afterwards.
        $this->post(route('orders.rates', $order), ['items' => [['id' => $broiler->id, 'rate' => 550]]])->assertRedirect();
        $this->assertSame('127175.00', $order->fresh()->total_amount);

        // A delivered order cannot be reopened while it has payments.
        $this->from(route('orders.index'))->post(route('orders.reopen', $order))->assertRedirect(route('orders.index'));
        $this->assertSame(OrderStatus::Delivered, $order->fresh()->status);
    }

    public function test_order_validation_messages_point_at_the_right_field(): void
    {
        $this->post(route('orders.store'), [
            'customer_id' => 999,
            'delivery_date' => 'tomorrow',
            'items' => [['poultry_type' => 'layer', 'quantity' => 0, 'unit' => 'kg']],
        ])->assertSessionHasErrors(['customer_id', 'delivery_date', 'items.0.quantity', 'items.0.unit']);

        $this->post(route('orders.store'), ['customer_id' => Customer::factory()->create()->id, 'delivery_date' => today()->toDateString()])
            ->assertSessionHasErrors('items');
    }

    public function test_orders_can_be_confirmed_failed_and_cancelled(): void
    {
        $this->setSellingRates();
        $trip = Trip::factory()->create();
        $order = Order::factory()->withItem()->create(['status' => OrderStatus::NeedsConfirmation]);

        // It can have a driver already, but it is not on the phone until someone has checked it.
        $this->post(route('orders.assign'), ['order_ids' => [$order->id], 'trip_id' => $trip->id]);
        $this->assertSame($trip->id, $order->fresh()->trip_id);
        $this->assertNull($order->fresh()->sent_at);

        $this->post(route('orders.confirm', $order));
        $this->assertSame(OrderStatus::Pending, $order->fresh()->status);
        $this->assertNotNull($order->fresh()->sent_at);

        $this->post(route('orders.fail', $order), [])->assertSessionHasErrors('reason');
        $this->post(route('orders.fail', $order), ['reason' => 'Customer closed']);
        $this->assertSame(OrderStatus::Failed, $order->fresh()->status);

        $this->post(route('orders.reopen', $order));
        $this->post(route('orders.cancel', $order));
        $this->assertSame(OrderStatus::Cancelled, $order->fresh()->status);
    }

    public function test_customers_are_managed_and_a_whatsapp_customer_is_marked_checked_on_save(): void
    {
        $this->post(route('customers.store'), ['name' => 'Grill House', 'phone' => '0300 1234567', 'area' => 'DHA', 'opening_balance' => 5000, 'credit_limit' => 100000])
            ->assertRedirect();

        $customer = Customer::sole();
        $this->assertSame('923001234567', $customer->phone);
        $this->assertSame(5000.0, $customer->balance());

        $customer->update(['needs_review' => true]);
        $this->put(route('customers.update', $customer), ['name' => 'Grill House DHA', 'phone' => '0300 1234567'])->assertRedirect();
        $this->assertFalse($customer->fresh()->needs_review);

        $this->post(route('customers.store'), ['name' => 'Copy', 'phone' => '+92 300 1234567'])->assertSessionHasErrors('phone');

        Order::factory()->for($customer)->withItem()->create();
        $this->delete(route('customers.destroy', $customer));
        $this->assertModelExists($customer);
    }

    public function test_drivers_vehicles_and_daily_assignment(): void
    {
        $today = today()->toDateString();

        $this->post(route('fleet.drivers.store'), [
            'name' => 'Bilal Ahmed', 'phone' => '0301 1112223',
            'login_email' => 'bilal@example.com', 'login_password' => 'secret-pass-1',
        ])->assertRedirect(route('drivers.index'));
        $this->post(route('fleet.vehicles.store'), ['name' => 'Shehzore 1', 'plate_number' => 'lea-1234', 'capacity_kg' => 2500])
            ->assertRedirect(route('vehicles.index'));

        $driver = Driver::sole();
        $vehicle = Vehicle::sole();
        $this->assertSame('LEA-1234', $vehicle->plate_number);
        $this->assertSame(UserRole::Driver, $driver->user->role);
        $this->assertSame('bilal@example.com', $driver->user->email);

        $this->post(route('assignments.store'), ['trip_date' => $today, 'driver_id' => $driver->id, 'vehicle_id' => $vehicle->id])
            ->assertRedirect(route('assignments.index', ['date' => $today]));
        $trip = Trip::sole();

        // The same driver cannot be used twice on one day.
        $this->from(route('assignments.index'))
            ->post(route('assignments.store'), ['trip_date' => $today, 'driver_id' => $driver->id, 'vehicle_id' => Vehicle::factory()->create()->id])
            ->assertRedirect(route('assignments.index'));
        $this->assertSame(1, Trip::count());

        $this->setSellingRates($today);
        $order = Order::factory()->withItem()->create();
        $pickup = PurchasePlanItem::factory()->create();

        $this->post(route('assignments.assign', $trip), ['order_ids' => [$order->id], 'pickup_ids' => [$pickup->id]])->assertRedirect();
        $this->assertSame($trip->id, $order->fresh()->trip_id);
        $this->assertSame($trip->id, $pickup->fresh()->trip_id);

        // Both are on the driver's phone at once.
        $this->assertNotNull($order->fresh()->sent_at);
        $this->assertNotNull($pickup->fresh()->sent_at);

        // Removing the assignment hands everything back.
        $this->delete(route('assignments.destroy', $trip))->assertRedirect();
        $this->assertNull($order->fresh()->trip_id);
        $this->assertNull($order->fresh()->sent_at);
        $this->assertNull($pickup->fresh()->trip_id);
    }

    public function test_the_cashier_records_a_partial_payment_and_the_rest_stays_outstanding(): void
    {
        $cashier = User::factory()->role(UserRole::Accountant)->create();
        $customer = Customer::factory()->create();
        $order = app(OrderService::class)->deliver(
            app(OrderService::class)->create($customer, today()->subDay()->toDateString(), [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 500]]),
        );

        // Owes 50,000 and pays 30,000.
        $this->actingAs($cashier)
            ->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 30000, 'note' => 'Paid at shop'])
            ->assertRedirect();

        $payment = Payment::sole();
        $this->assertSame($order->id, $payment->order_id);
        $this->assertSame($cashier->id, $payment->collected_by);
        $this->assertSame(today()->toDateString(), $payment->paid_on);
        $this->assertSame('collection', $payment->source->value);
        $this->assertSame('20000.00', $payment->balance_after);
        $this->assertSame(20000.0, $customer->fresh()->balance());

        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 0])->assertSessionHasErrors('amount');
        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 100, 'paid_on' => today()->addDay()->toDateString()])
            ->assertSessionHasErrors('paid_on');

        // Only the owner may remove a payment.
        $this->delete(route('payments.destroy', $payment))->assertForbidden();
        $this->actingAs($this->user)->delete(route('payments.destroy', $payment))->assertRedirect();
        $this->assertSame(50000.0, $customer->fresh()->balance());
    }

    public function test_warehouse_returns_losses_and_corrections_are_tracked(): void
    {
        $stock = app(StockService::class);
        $vendor = Vendor::factory()->create();

        $this->post(route('bulk-purchases.store'), [
            'vendor_id' => $vendor->id, 'purchase_date' => today()->toDateString(),
            'poultry_type' => 'broiler', 'quantity' => 25, 'unit' => 'maund', 'rate' => 20800, 'rate_unit' => 'maund',
        ])->assertRedirect(route('bulk-purchases.index'));

        $purchase = Purchase::sole();
        $this->assertSame('1000.00', $purchase->quantity);
        $this->assertSame('520000.00', $purchase->amount);
        $this->assertSame(1000.0, $stock->warehouseBalance(PoultryType::Broiler));

        $this->post(route('warehouse.returns.store'), ['poultry_type' => 'breeder', 'quantity' => 35, 'note' => 'Unsold'])->assertRedirect(route('warehouse.index'));
        $this->assertSame(35.0, $stock->warehouseBalance(PoultryType::Breeder));

        $this->post(route('warehouse.losses.store'), ['poultry_type' => 'broiler', 'quantity' => 12])->assertSessionHasErrors('reason');
        $this->post(route('warehouse.losses.store'), ['poultry_type' => 'broiler', 'quantity' => 12, 'reason' => 'Dead birds']);
        $this->assertSame(988.0, $stock->warehouseBalance(PoultryType::Broiler));

        $this->post(route('warehouse.adjustments.store'), ['poultry_type' => 'broiler', 'counted' => 980])->assertSessionHasErrors('reason');
        $this->post(route('warehouse.adjustments.store'), ['poultry_type' => 'broiler', 'counted' => 980, 'reason' => 'Evening count']);
        $this->assertSame(980.0, $stock->warehouseBalance(PoultryType::Broiler));

        // Who changed the stock, and why, is on record.
        $log = ActivityLog::where('action', 'stock.adjusted')->sole();
        $this->assertSame($this->user->id, $log->user_id);
        $this->assertStringContainsString('Evening count', $log->description);

        // Stock still out with a driver can be settled in one click.
        $trip = Trip::factory()->create();
        $order = Order::factory()->withItem(PoultryType::Broiler, 50)->create(['trip_id' => $trip->id]);
        app(OrderService::class)->deliver($order);
        $this->assertSame(-50.0, $stock->tripBalance($trip, PoultryType::Broiler));

        $this->post(route('warehouse.settle', $trip), ['poultry_type' => 'broiler', 'action' => 'return'])->assertRedirect(route('warehouse.index'));
        $this->assertSame(0.0, $stock->tripBalance($trip, PoultryType::Broiler));
        $this->assertSame(930.0, $stock->warehouseBalance(PoultryType::Broiler));

        $this->delete(route('bulk-purchases.destroy', $purchase))->assertRedirect();
        $this->assertSame(-70.0, $stock->warehouseBalance(PoultryType::Broiler));
    }

    public function test_vendor_payments_reduce_what_we_owe(): void
    {
        $vendor = Vendor::factory()->create(['opening_balance' => 10000]);

        $this->post(route('vendors.pay', $vendor), ['amount' => 4000, 'method' => 'bank'])->assertRedirect(route('vendors.index'));

        $this->assertSame('4000.00', VendorPayment::sole()->amount);
        $this->assertSame(6000.0, $vendor->fresh()->balance());

        $this->get(route('vendors.index'))->assertInertia(fn ($page) => $page->where('vendors.0.balance', 6000)->where('totalPayable', 6000));
    }

    public function test_the_owner_manages_staff_logins(): void
    {
        $this->post(route('users.store'), ['name' => 'Munshi Aslam', 'email' => 'munshi@example.com', 'role' => 'accountant', 'password' => 'secret-pass-1'])
            ->assertRedirect(route('users.index'));

        $munshi = User::where('email', 'munshi@example.com')->sole();
        $this->assertSame(UserRole::Accountant, $munshi->role);
        $token = $munshi->createToken('mobile');

        $this->put(route('users.update', $munshi), ['name' => 'Munshi Aslam', 'email' => 'munshi@example.com', 'role' => 'accountant', 'is_active' => false])
            ->assertRedirect(route('users.index'));

        $this->assertFalse($munshi->fresh()->is_active);
        $this->assertSame(0, $munshi->tokens()->count()); // signed out of the mobile app too
        $this->assertModelMissing($token->accessToken);

        // The owner cannot take away their own access.
        $this->put(route('users.update', $this->user), ['name' => $this->user->name, 'email' => $this->user->email, 'role' => 'manager']);
        $this->assertSame(UserRole::Admin, $this->user->fresh()->role);
    }

    public function test_the_owner_switches_the_mobile_app_on_and_off_for_a_munshi(): void
    {
        $munshi = ['name' => 'Munshi Aslam', 'email' => 'munshi@example.com', 'role' => 'accountant'];

        $this->post(route('users.store'), [...$munshi, 'password' => 'secret-pass-1', 'app_access' => '1'])
            ->assertRedirect(route('users.index'));

        $user = User::where('email', 'munshi@example.com')->sole();
        $this->assertTrue($user->app_access);
        $this->assertTrue($user->canUseApp());
        $user->createToken('mobile');

        // Taking the app away signs them out of it, but they keep the website.
        $this->put(route('users.update', $user), [...$munshi, 'is_active' => '1', 'app_access' => '0']);

        $this->assertFalse($user->fresh()->app_access);
        $this->assertTrue($user->fresh()->is_active);
        $this->assertSame(0, $user->tokens()->count());

        // Only a Munshi has the switch.
        $this->put(route('users.update', $user), [...$munshi, 'role' => 'manager', 'app_access' => '1']);
        $this->assertFalse($user->fresh()->app_access);
    }

    public function test_a_driver_login_made_in_users_gets_a_driver_profile(): void
    {
        // A driver needs a phone number.
        $this->post(route('users.store'), ['name' => 'Bilal', 'email' => 'bilal@example.com', 'role' => 'driver', 'password' => 'secret-pass-1'])
            ->assertSessionHasErrors('phone');

        // An existing driver without a login is taken over, not copied.
        $existing = Driver::factory()->create(['phone' => '923011112223', 'user_id' => null]);

        $this->post(route('users.store'), [
            'name' => 'Bilal Ahmed', 'email' => 'bilal@example.com', 'phone' => '0301 1112223', 'role' => 'driver', 'password' => 'secret-pass-1',
        ])->assertRedirect(route('users.index'));

        $user = User::where('email', 'bilal@example.com')->sole();
        $this->assertSame('923011112223', $user->phone);
        $this->assertSame($existing->id, $user->driver->id);
        $this->assertSame('Bilal Ahmed', $existing->fresh()->name);

        // A new driver login with a new number makes a new profile.
        $this->post(route('users.store'), [
            'name' => 'Hamza', 'email' => 'hamza@example.com', 'phone' => '0301 9998887', 'role' => 'driver', 'password' => 'secret-pass-1',
        ]);
        $hamza = User::where('email', 'hamza@example.com')->sole();
        $this->assertSame('923019998887', $hamza->driver->phone);

        // Switching the login off stops the driver working too; making them an accountant lets the profile go.
        $this->put(route('users.update', $hamza), ['name' => 'Hamza', 'email' => 'hamza@example.com', 'phone' => '0301 9998887', 'role' => 'driver', 'is_active' => false]);
        $this->assertFalse($hamza->driver->fresh()->is_active);

        $profile = $hamza->driver;
        $this->put(route('users.update', $hamza), ['name' => 'Hamza', 'email' => 'hamza@example.com', 'phone' => '0301 9998887', 'role' => 'accountant']);
        $this->assertNull($profile->fresh()->user_id);
        $this->assertModelExists($profile);
    }

    public function test_the_driver_screen_actions_work_for_the_drivers_own_tasks(): void
    {
        $driverUser = User::factory()->role(UserRole::Driver)->create();
        $trip = Trip::factory()->create(['driver_id' => Driver::factory()->create(['user_id' => $driverUser->id])->id]);
        $orders = app(OrderService::class);
        $this->setSellingRates();
        $order = Order::factory()->withItem(PoultryType::Layer, 20, 400)->create();
        $orders->assign([$order], $trip);
        $other = Order::factory()->withItem()->create();
        $this->fillVehicle($trip, PoultryType::Layer, 20);

        $this->actingAs($driverUser);

        $this->post(route('driver.start', $order))->assertRedirect(route('driver.index'));
        $this->post(route('driver.deliver', $order), ['amount_collected' => 8000])->assertRedirect(route('driver.index'));
        $this->assertSame(OrderStatus::Delivered, $order->fresh()->status);
        $this->assertSame('paid', $order->fresh()->paymentStatus());

        // Only what is on the vehicle can be brought back.
        $stock = app(StockService::class);
        $this->post(route('driver.returns.store'), ['poultry_type' => 'layer', 'quantity' => 3]);
        $this->assertSame(0.0, $stock->warehouseBalance(PoultryType::Layer));
        $stock->adjustTo(PoultryType::Layer, 30, 'Counted');
        $stock->load(PoultryType::Layer, 30, $trip);
        $this->post(route('driver.returns.store'), ['poultry_type' => 'layer', 'quantity' => 3])->assertRedirect(route('driver.index'));
        $this->assertSame(27.0, $stock->tripBalance($trip, PoultryType::Layer));
        $this->post(route('driver.fail', $other), ['reason' => 'x'])->assertForbidden();
    }
}
