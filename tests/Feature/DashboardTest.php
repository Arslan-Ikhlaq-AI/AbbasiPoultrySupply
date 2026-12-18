<?php

namespace Tests\Feature;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DashboardTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_are_redirected_to_the_login_page(): void
    {
        $this->get(route('dashboard'))->assertRedirect(route('login'));
    }

    public function test_authenticated_users_can_visit_the_dashboard(): void
    {
        $this->actingAs(User::factory()->create())->get(route('dashboard'))->assertOk();
    }

    public function test_the_dashboard_shows_todays_real_numbers(): void
    {
        DailyRate::factory()->create(['rate' => 515]);
        $customer = Customer::factory()->create(['credit_limit' => 1000]);
        $orders = app(OrderService::class);

        $delivered = $orders->create($customer, today()->toDateString(), [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 550]]);
        $orders->deliver($delivered, amountCollected: 15000);
        $orders->create($customer, today()->toDateString(), [['poultry_type' => PoultryType::Breeder, 'quantity' => 40, 'rate' => 450]]);

        $this->actingAs(User::factory()->create())
            ->get(route('dashboard'))
            ->assertInertia(fn ($page) => $page
                ->component('dashboard')
                ->where('rates.0.poultry_type', 'broiler')
                ->where('rates.0.best.rate', 515)
                ->where('orders.total', 2)
                ->where('orders.open', 1)
                ->where('orders.delivered', 1)
                ->where('money.sales_today', 55000)
                ->where('money.collected_today', 15000)
                ->where('money.outstanding', 40000)
                ->has('pending_deliveries', 1)
                ->has('steps', 7)
                ->where('steps.0.done', true)   // rates received
                ->where('steps.2.done', false)  // nothing planned yet
                ->has('stock', 3)
                // Breeder still to deliver with nothing planned; broiler was delivered without any
                // stock on record (warehouse below zero); the customer is over their credit limit.
                ->has('alerts', 3)
            );
    }

    public function test_the_plan_step_is_done_once_every_pickup_is_with_a_driver(): void
    {
        $plans = app(PurchasePlanService::class);
        $item = $plans->addItem($plans->forDate(today()->toDateString()), Vendor::factory()->create(), PoultryType::Broiler, 300, 520);
        $this->actingAs(User::factory()->create());

        // No driver yet: it waits, and the step is still open.
        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page
            ->where('plan.waiting', 1)
            ->where('plan.sent', false)
            ->where('steps.2.done', false));

        // Given to a driver: on the phone, nothing to confirm or send.
        $plans->assign($item, Trip::factory()->create());

        $this->get(route('dashboard'))->assertInertia(fn ($page) => $page
            ->where('plan.waiting', 0)
            ->where('plan.sent', true)
            ->where('steps.2.done', true));
    }

    public function test_drivers_are_sent_to_their_own_screen(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create())
            ->get(route('dashboard'))
            ->assertRedirect(route('driver.index'));
    }

    public function test_switched_off_accounts_cannot_open_anything(): void
    {
        $this->actingAs(User::factory()->create(['is_active' => false]))
            ->get(route('dashboard'))
            ->assertForbidden();
    }
}
