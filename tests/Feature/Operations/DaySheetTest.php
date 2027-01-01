<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Expense;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Vendor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class DaySheetTest extends TestCase
{
    use RefreshDatabase;

    private const string DAY = '2026-12-09';

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-10 12:00:00');
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());

        Purchase::query()->create([
            'vendor_id' => Vendor::factory()->create(['name' => 'Bilal'])->id, 'purchase_date' => self::DAY,
            'poultry_type' => PoultryType::Broiler, 'quantity' => 400, 'rate' => 400, 'amount' => 160000, 'kind' => 'daily',
        ]);

        // 2 maund in two deliveries for one customer, 15 kg on the scale for the other.
        $shop = Customer::factory()->create(['name' => 'دکان', 'route_position' => 1]);
        $this->deliver($shop, 40, 20000);
        $this->deliver($shop, 40, 20000);
        $this->deliver(Customer::factory()->create(['name' => 'Hotel']), 15.79, 7895);

        StockMovement::query()->create([
            'movement_date' => self::DAY, 'poultry_type' => PoultryType::Broiler, 'type' => StockMovementType::Loss,
            'quantity' => 8, 'warehouse_change' => -8, 'vehicle_change' => 0,
        ]);
        Expense::query()->create(['expense_date' => self::DAY, 'name' => 'Diesel', 'amount' => 5000, 'paid_amount' => 0]);
    }

    private function deliver(Customer $customer, float $quantity, float $amount): void
    {
        Order::query()->create([
            'customer_id' => $customer->id, 'delivery_date' => self::DAY, 'status' => 'delivered', 'total_amount' => $amount,
        ])->items()->create([
            'poultry_type' => PoultryType::Broiler, 'quantity' => $quantity, 'delivered_quantity' => $quantity, 'rate' => 500, 'amount' => $amount,
        ]);
    }

    public function test_the_sheet_shows_the_day(): void
    {
        $this->get(route('reports.day', ['date' => self::DAY]))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('reports/day')
            ->where('sheet.bought.broiler', ['suppliers' => ['Bilal'], 'weight' => '10 / 400', 'amount' => 160000])
            ->where('sheet.bought.layer', null)
            ->has('sheet.customers', 2)
            ->where('sheet.customers.0.quantities.broiler', '2 / 76')
            ->where('sheet.customers.0.amount', 40000)
            ->where('sheet.customers.1.quantities.broiler', '0.395 / 15')
            ->where('sheet.loss.quantities.broiler', '0.2 / 8')
            ->where('sheet.loss.amount', 3200)
            ->where('sheet.expenses.0.name', 'Diesel')
            ->where('sheet.totals', ['sale' => 47895, 'purchase' => 160000, 'gross_profit' => -112105, 'expense' => 5000, 'net_profit' => -117105]));
    }

    public function test_the_pdf_downloads_for_a_day_a_month_and_an_empty_day(): void
    {
        foreach ([['date' => self::DAY], ['date' => self::DAY, 'month' => 1], ['date' => '2026-11-01', 'month' => 1]] as $query) {
            $response = $this->get(route('reports.day-pdf', $query))->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->assertStringStartsWith('%PDF', (string) $response->getContent());
        }
    }

    public function test_drivers_cannot_open_or_download_it(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create());

        $this->get(route('reports.day'))->assertRedirect(route('driver.index'));
        $this->get(route('reports.day-pdf'))->assertRedirect(route('driver.index'));
    }
}
