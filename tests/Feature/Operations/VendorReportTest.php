<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Purchase;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class VendorReportTest extends TestCase
{
    use RefreshDatabase;

    private Vendor $bilal;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-24 12:00:00');
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());

        $this->bilal = Vendor::factory()->create(['name' => 'Bilal', 'opening_balance' => 1000]);
        $this->buy($this->bilal, '2026-11-30', PoultryType::Broiler, 40, 100, 4000);
        $this->buy($this->bilal, '2026-12-21', PoultryType::Broiler, 1600, 315, 504000);
        $this->pay($this->bilal, '2026-12-22', 509000, 'bank');
        $this->buy($this->bilal, '2026-12-24', PoultryType::Broiler, 400, 365, 146000);
        $this->buy($this->bilal, '2026-12-24', PoultryType::Layer, 10, 500, 5000);
        $this->pay($this->bilal, '2026-12-24', 100000, 'cash');

        $this->pay(Vendor::factory()->create(['name' => 'علی', 'kind' => 'broker', 'opening_balance' => 0]), '2026-12-23', 700, 'cash');
    }

    private function buy(Vendor $vendor, string $date, PoultryType $type, float $quantity, float $rate, float $amount): void
    {
        Purchase::query()->create([
            'vendor_id' => $vendor->id, 'purchase_date' => $date, 'poultry_type' => $type,
            'quantity' => $quantity, 'rate' => $rate, 'amount' => $amount, 'kind' => 'daily',
        ]);
    }

    private function pay(Vendor $vendor, string $date, float $amount, string $method): void
    {
        VendorPayment::query()->create(['vendor_id' => $vendor->id, 'paid_on' => $date, 'amount' => $amount, 'method' => $method]);
    }

    public function test_it_shows_every_pickup_payment_and_balance(): void
    {
        $this->get(route('reports.vendors'))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('reports/vendors')
            ->has('report.vendors', 2)
            ->has('report.vendors.0', fn (Assert $v) => $v
                ->where('name', 'Bilal')
                ->where('opening', 5000)
                ->has('rows', 4)
                ->where('rows.0.rate', 12600)
                ->where('rows.0.weight', '40 maund')
                ->where('rows.0.balance', 509000)
                ->where('rows.1.amount', null)
                ->where('rows.1.payment', 509000)
                ->where('rows.1.balance', 0)
                ->where('rows.2.balance', 146000)
                ->where('rows.2.payment', null)
                // The day's payment is on its last pickup.
                ->where('rows.3.payment', 100000)
                ->where('rows.3.balance', 51000)
                ->where('closing', 51000)
                ->where('weights', ['50 maund', '10 pcs'])
                ->etc())
            ->where('report.totals', ['vendors' => 2, 'pickups' => 3, 'amount' => 655000, 'paid' => 609700, 'owed' => 51000, 'advance' => 700]));

        $this->assertSame(51000.0, $this->bilal->balance());
    }

    public function test_filters_hide_lines_but_keep_the_real_balance(): void
    {
        $this->get(route('reports.vendors', ['type' => 'layer', 'show' => 'pickups']))->assertInertia(fn (Assert $page) => $page
            ->has('report.vendors', 1)
            ->has('report.vendors.0.rows', 1)
            ->where('report.vendors.0.rows.0.balance', 151000)
            ->where('report.vendors.0.closing', 51000));

        $this->get(route('reports.vendors', ['method' => 'bank', 'show' => 'payments']))->assertInertia(fn (Assert $page) => $page
            ->has('report.vendors', 1)->has('report.vendors.0.rows', 1)->where('report.totals.paid', 509000));

        foreach ([['vendor_kind' => 'broker'], ['balance' => 'advance']] as $query) {
            $this->get(route('reports.vendors', $query))->assertInertia(fn (Assert $page) => $page
                ->has('report.vendors', 1)->where('report.vendors.0.name', 'علی'));
        }

        $this->get(route('reports.vendors', ['vendor' => $this->bilal->id, 'purchase_kind' => 'stocking', 'show' => 'pickups']))
            ->assertInertia(fn (Assert $page) => $page->has('report.vendors', 1)->has('report.vendors.0.rows', 0));
    }

    public function test_the_pdf_and_excel_files_download(): void
    {
        foreach ([[], ['vendor' => $this->bilal->id], ['type' => 'breeder', 'show' => 'pickups']] as $query) {
            $pdf = $this->get(route('reports.vendors-pdf', $query))->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->assertStringStartsWith('%PDF', (string) $pdf->getContent());
        }

        $this->assertStringContainsString('Bilal,2026-12-21,Broiler,12600,40,maund,504000', $this->get(route('reports.vendors-export'))->assertOk()->streamedContent());
    }

    public function test_drivers_cannot_open_it(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create());

        foreach (['reports.vendors', 'reports.vendors-pdf', 'reports.vendors-export'] as $route) {
            $this->get(route($route))->assertRedirect(route('driver.index'));
        }
    }
}
