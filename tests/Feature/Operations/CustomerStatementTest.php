<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class CustomerStatementTest extends TestCase
{
    use RefreshDatabase;

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-24 12:00:00');
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());
        $this->customer = Customer::factory()->create(['name' => 'نور اکبر خان', 'opening_balance' => 0]);

        $first = $this->deliver('2026-12-21', 120000, 40000, [
            [PoultryType::Broiler, 40, 420, 16800], [PoultryType::Breeder, 120, 760, 91200], [PoultryType::Layer, 40, 300, 12000],
        ]);
        $this->pay('2026-12-21', 40000, 'cash', $first);
        $this->deliver('2026-12-23', 16800, 0, [[PoultryType::Broiler, 40, 420, 16800]]);
        $this->pay('2026-12-23', 20000, 'bank');
    }

    /** @param  list<array{PoultryType, float, float, float}>  $items */
    private function deliver(string $date, float $total, float $paid, array $items): Order
    {
        $order = Order::query()->create([
            'customer_id' => $this->customer->id, 'delivery_date' => $date, 'status' => 'delivered', 'total_amount' => $total, 'paid_amount' => $paid,
        ]);

        foreach ($items as [$type, $quantity, $rate, $amount]) {
            $order->items()->create(['poultry_type' => $type, 'quantity' => $quantity, 'delivered_quantity' => $quantity, 'rate' => $rate, 'amount' => $amount]);
        }

        return $order;
    }

    private function pay(string $date, float $amount, string $method, ?Order $order = null): void
    {
        Payment::query()->create([
            'customer_id' => $this->customer->id, 'order_id' => $order?->id, 'amount' => $amount, 'paid_on' => $date, 'method' => $method,
            'source' => 'collection', 'balance_before' => 0, 'balance_after' => 0, 'receipt' => "R-{$date}",
        ]);
    }

    /** @param  array<string, mixed>  $query */
    private function open(array $query = []): TestResponse
    {
        return $this->get(route('reports.index', ['customer' => $this->customer->id, ...$query]))->assertOk();
    }

    public function test_each_day_has_its_items_amount_payment_and_balance(): void
    {
        $this->open()->assertInertia(fn (Assert $page) => $page
            ->has('statement.rows', 2)
            ->where('statement.rows.0.lines.items', ['Broiler 1 maund', 'Breeder 120 kg', 'Layer 40 pcs'])
            ->where('statement.rows.0.lines.weight', ['38 kg', '120 kg', '-'])
            ->where('statement.rows.0.lines.rate', ['16,800', '760', '300'])
            ->where('statement.rows.0.amount', 120000)
            ->where('statement.rows.0.payment', 40000)
            ->where('statement.rows.0.balance', 80000)
            ->where('statement.rows.1.balance', 76800)
            ->where('statement.closing', 76800));

        // Days before the first one come in as the previous balance.
        $this->open(['from' => '2026-12-22'])->assertInertia(fn (Assert $page) => $page
            ->has('statement.rows', 1)
            ->where('statement.opening', 80000)
            ->where('statement.closing', 76800));
    }

    public function test_filters_choose_the_rows_but_the_balance_stays_the_whole_account(): void
    {
        $this->open(['method' => 'bank'])->assertInertia(fn (Assert $page) => $page
            ->where('filters.show', 'payments')
            ->has('statement.rows', 1)
            ->where('statement.rows.0.amount', null)
            ->where('statement.rows.0.payment', 20000)
            ->where('statement.rows.0.balance', 76800)
            ->where('report.totals.received', 20000)
            ->where('report.account.received', 60000));

        $this->open(['bill' => 'partial'])->assertInertia(fn (Assert $page) => $page
            ->has('statement.rows', 1)
            ->where('statement.rows.0.date', '2026-12-21'));

        $this->open(['type' => 'layer', 'show' => 'deliveries'])->assertInertia(fn (Assert $page) => $page
            ->has('statement.rows', 1)
            ->where('statement.rows.0.amount', 12000)
            ->where('statement.rows.0.payment', null));

        $this->open(['columns' => 'rate'])->assertInertia(fn (Assert $page) => $page
            ->where('filters.columns', ['date', 'items', 'rate', 'amount', 'payment', 'balance']));
    }

    public function test_the_pdf_downloads(): void
    {
        foreach ([[], ['columns' => ''], ['method' => 'cash'], ['from' => '2020-01-01', 'to' => '2020-01-02']] as $query) {
            $response = $this->get(route('reports.pdf', ['customer' => $this->customer->id, ...$query]))
                ->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->assertStringStartsWith('%PDF', (string) $response->getContent());
        }

        $this->get(route('reports.pdf'))->assertNotFound();
    }
}
