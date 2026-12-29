<?php

namespace Tests\Feature\Operations;

use App\Enums\UserRole;
use App\Models\Expense;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class FullDayReportTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-10 12:00:00');
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());
        Expense::query()->create(['expense_date' => '2026-12-09', 'name' => 'Diesel', 'amount' => 5000, 'paid_amount' => 5000]);
    }

    public function test_it_shows_the_same_figures_as_the_two_reports(): void
    {
        $query = ['date' => '2026-12-09'];
        $sheet = $this->get(route('reports.day', $query))->inertiaProps('sheet');
        $report = $this->get(route('reports.payments', $query))->inertiaProps('report');

        $this->get(route('reports.full-day', $query))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('reports/full-day')
            ->where('date', '2026-12-09')
            ->where('sheet', $sheet)
            ->where('sheet.totals.expense', 5000)
            ->where('report', $report)
            ->where('report.expenses_total', 5000));
    }

    public function test_the_pdf_downloads_for_a_day_a_month_and_an_empty_day(): void
    {
        foreach ([['date' => '2026-12-09'], ['date' => '2026-12-09', 'month' => 1], ['date' => '2026-11-01', 'month' => 1]] as $query) {
            $pdf = $this->get(route('reports.full-day-pdf', $query))->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->assertStringStartsWith('%PDF', (string) $pdf->getContent());
        }
    }

    public function test_the_month_has_the_days_with_only_a_payment_too(): void
    {
        VendorPayment::query()->create(['vendor_id' => Vendor::factory()->create()->id, 'paid_on' => '2026-12-05', 'amount' => 100, 'method' => 'cash']);

        $pdf = (string) $this->get(route('reports.full-day-pdf', ['date' => '2026-12-09', 'month' => 1]))->assertOk()->getContent();

        $this->assertSame(2, preg_match_all('#/Type /Page\b(?!s)#', $pdf));
    }

    public function test_drivers_cannot_open_or_download_it(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Driver)->create());

        $this->get(route('reports.full-day'))->assertRedirect(route('driver.index'));
        $this->get(route('reports.full-day-pdf'))->assertRedirect(route('driver.index'));
    }
}
