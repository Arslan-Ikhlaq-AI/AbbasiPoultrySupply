<?php

namespace Tests\Feature\Operations;

use App\Enums\ClearanceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\OrderService;
use App\Services\PaymentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * The payments section: statuses, bills, the received list, receipts and
 * paying vendors.
 */
class PaymentsTest extends TestCase
{
    use RefreshDatabase;

    private User $cashier;

    protected function setUp(): void
    {
        parent::setUp();

        $this->cashier = User::factory()->role(UserRole::Accountant)->create();
        $this->actingAs($this->cashier);
    }

    /** A delivered order worth quantity x 500. */
    private function delivered(Customer $customer, int $daysAgo, int $quantity = 100): Order
    {
        $orders = app(OrderService::class);

        return $orders->deliver(
            $orders->create($customer, today()->subDays($daysAgo)->toDateString(), [
                ['poultry_type' => PoultryType::Broiler, 'quantity' => $quantity, 'rate' => 500],
            ]),
        );
    }

    public function test_a_cheque_waits_to_clear_and_cash_is_received_at_once(): void
    {
        $customer = Customer::factory()->create();
        $this->delivered($customer, 2);

        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 10000, 'method' => 'cheque', 'reference' => 'CHQ-4471'])
            ->assertRedirect();
        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 5000, 'method' => 'cash'])
            ->assertRedirect();
        // A bank transfer the cashier has not seen in the account yet.
        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 2000, 'method' => 'bank', 'pending' => '1'])
            ->assertRedirect();

        $cheque = Payment::where('method', 'cheque')->sole();
        $this->assertSame(ClearanceStatus::Pending, $cheque->status);
        $this->assertSame('CHQ-4471', $cheque->reference);
        $this->assertNull($cheque->cleared_on);

        $cash = Payment::where('method', 'cash')->sole();
        $this->assertSame(ClearanceStatus::Cleared, $cash->status);
        $this->assertSame(today()->toDateString(), $cash->cleared_on);

        $this->assertSame(ClearanceStatus::Pending, Payment::where('method', 'bank')->sole()->status);

        // Waiting money still counts as paid.
        $this->assertSame(33000.0, $customer->fresh()->balance());
    }

    public function test_a_cleared_cheque_is_marked_received(): void
    {
        $customer = Customer::factory()->create();
        $this->delivered($customer, 1);
        $receipt = app(PaymentService::class)->collect($customer, 20000, method: PaymentMethod::Cheque)->first()->receipt;

        $this->post(route('payments.clear', $receipt), ['cleared_on' => today()->toDateString()])->assertRedirect();

        $this->assertSame(ClearanceStatus::Cleared, Payment::sole()->status);
        $this->assertSame(today()->toDateString(), Payment::sole()->cleared_on);

        // Only a waiting payment can be cleared again or bounce.
        $this->post(route('payments.clear', $receipt))->assertInertiaFlash('toast.type', 'error');
        $this->post(route('payments.bounce', $receipt))->assertInertiaFlash('toast.type', 'error');
        $this->assertSame(ClearanceStatus::Cleared, Payment::sole()->status);
    }

    public function test_a_bounced_cheque_is_owed_again_and_leaves_every_total(): void
    {
        $customer = Customer::factory()->create(['opening_balance' => 5000]);
        $old = $this->delivered($customer, 10, 40);   // 20,000
        $new = $this->delivered($customer, 0, 60);    // 30,000, today

        // One cheque of 35,000 pays the old delivery, the opening balance and part of today's.
        $rows = app(PaymentService::class)->collect($customer, 35000, method: PaymentMethod::Cheque, order: $old);
        $this->assertCount(3, $rows);
        $this->assertSame(20000.0, $customer->fresh()->balance());
        $this->assertSame('paid', $old->fresh()->paymentStatus());

        $this->post(route('payments.bounce', $rows->first()->receipt), ['reason' => 'Insufficient funds'])->assertRedirect();

        // Everything is owed again: 5,000 + 20,000 + 30,000.
        $this->assertSame(55000.0, $customer->fresh()->balance());
        $this->assertSame(5000.0, $customer->fresh()->openingOutstanding());
        $this->assertSame('unpaid', $old->fresh()->paymentStatus());
        $this->assertSame('unpaid', $new->fresh()->paymentStatus());

        // Hidden from totals, still kept as a record.
        $this->assertSame(0, Payment::count());
        $this->assertSame(3, Payment::withBounced()->where('status', 'bounced')->where('status_note', 'Insufficient funds')->count());

        $this->get(route('payments.index'))->assertInertia(fn (Assert $page) => $page
            ->where('summary.outstanding', 55000)
            ->where('summary.collected', 0)
            ->where('summary.pending_count', 0)
            // Shown in the day's list, marked as bounced.
            ->has('collections', 3)
            ->where('collections.0.status', 'bounced')
        );

        // The customer can pay again with a new payment.
        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 55000])->assertRedirect();
        $this->assertSame(0.0, $customer->fresh()->balance());
        $this->assertSame('paid', $new->fresh()->paymentStatus());
    }

    public function test_removing_a_bounced_payment_does_not_take_the_money_back_twice(): void
    {
        $customer = Customer::factory()->create();
        $order = $this->delivered($customer, 1);
        $payment = app(PaymentService::class)->collect($customer, 20000, method: PaymentMethod::Cheque)->sole();

        app(PaymentService::class)->bounce($payment->receipt);
        app(PaymentService::class)->void($payment->fresh() ?? Payment::withBounced()->find($payment->id));

        $this->assertSame('0.00', $order->fresh()->paid_amount);
    }

    public function test_the_overview_shows_how_old_the_debt_is_and_cheques_waiting(): void
    {
        $customer = Customer::factory()->create(['opening_balance' => 3000]);
        $this->delivered($customer, 3, 10);    // 5,000 recent
        $this->delivered($customer, 20, 10);   // 5,000 overdue
        $this->delivered($customer, 90, 10);   // 5,000 very old
        // A cheque that pays part of the oldest delivery; the opening balance waits.
        app(PaymentService::class)->collect($customer, 4000, method: PaymentMethod::Cheque);

        $this->get(route('payments.index'))->assertInertia(fn (Assert $page) => $page
            ->component('payments/index')
            ->where('summary.outstanding', 14000)
            ->where('summary.pending_count', 1)
            ->where('summary.pending_amount', 4000)
            ->where('summary.overdue_amount', 6000)
            ->has('pending', 1)
            ->where('aging.0.key', '0-7')
            ->where('aging.0.amount', 5000)
            ->where('aging.1.amount', 5000)
            ->where('aging.3.key', '60+')
            ->where('aging.3.amount', 1000)
            ->where('aging.4.key', 'opening')
            ->where('aging.4.amount', 3000)
        );
    }

    public function test_bills_list_every_delivery_with_its_payment_status(): void
    {
        $ali = Customer::factory()->create(['name' => 'Ali Traders']);
        $bilal = Customer::factory()->create(['name' => 'Bilal Hotel']);

        $paid = $this->delivered($ali, 1, 10);       // 5,000, paid below
        $partial = $this->delivered($ali, 2, 20);    // 10,000, 2,000 paid below
        $overdue = $this->delivered($bilal, 15, 10); // 5,000, not paid

        app(PaymentService::class)->collect($ali, 5000, order: $paid);
        app(PaymentService::class)->collect($ali, 2000, order: $partial);

        $this->get(route('payments.bills'))->assertInertia(fn (Assert $page) => $page
            ->component('payments/bills')
            ->where('filters.status', 'open')
            ->where('counts.open.count', 2)
            ->where('counts.open.outstanding', 13000)
            ->where('counts.overdue.count', 1)
            ->where('counts.paid.count', 1)
            ->where('counts.all.count', 3)
            ->has('bills.data', 2)
            // Oldest first.
            ->where('bills.data.0.id', $overdue->id)
            ->where('bills.data.0.overdue', true)
            ->where('bills.data.0.payment_status', 'unpaid')
            ->where('bills.data.1.payment_status', 'partial')
            ->where('bills.data.1.customer.balance', 8000)
        );

        $this->get(route('payments.bills', ['status' => 'paid']))
            ->assertInertia(fn (Assert $page) => $page->has('bills.data', 1)->where('bills.data.0.id', $paid->id));

        $this->get(route('payments.bills', ['status' => 'all', 'q' => 'bilal']))
            ->assertInertia(fn (Assert $page) => $page->has('bills.data', 1)->where('counts.all.count', 1));

        $this->get(route('payments.bills', ['status' => 'all', 'q' => '#'.$partial->id]))
            ->assertInertia(fn (Assert $page) => $page->has('bills.data', 1)->where('bills.data.0.id', $partial->id));
    }

    public function test_the_received_list_filters_and_downloads(): void
    {
        $customer = Customer::factory()->create(['name' => 'Ali Traders']);
        $this->delivered($customer, 5, 100);
        $service = app(PaymentService::class);

        // One receipt split over the opening balance would be several rows: here, one row each.
        $service->collect($customer, 10000);
        $service->collect($customer, 7000, method: PaymentMethod::Online, reference: 'TXN99');
        $cheque = $service->collect($customer, 3000, method: PaymentMethod::Cheque)->first();
        $bounced = $service->collect($customer, 1000, method: PaymentMethod::Cheque)->first();
        $service->bounce($bounced->receipt);
        // Last month: outside the default dates.
        $service->collect($customer, 500, today()->subMonthsNoOverflow(2)->toDateString());

        $this->get(route('payments.history'))->assertInertia(fn (Assert $page) => $page
            ->component('payments/history')
            ->has('payments.data', 4)
            ->where('payments.meta.total', 4)
            ->where('summary.cleared.amount', 17000)
            ->where('summary.pending.amount', 3000)
            ->where('summary.bounced.amount', 1000)
            ->where('summary.bounced.count', 1)
            ->where('summary.by_method.0.value', 'cash')
            ->where('summary.by_method.0.amount', 10000)
        );

        $this->get(route('payments.history', ['status' => 'pending']))
            ->assertInertia(fn (Assert $page) => $page->has('payments.data', 1)->where('payments.data.0.receipt', $cheque->receipt));

        $this->get(route('payments.history', ['q' => 'TXN99']))
            ->assertInertia(fn (Assert $page) => $page->has('payments.data', 1)->where('payments.data.0.reference', 'TXN99'));

        $this->get(route('payments.history', ['method' => 'cheque', 'status' => 'bounced']))
            ->assertInertia(fn (Assert $page) => $page->has('payments.data', 1));

        $csv = $this->get(route('payments.export'))->assertOk()->streamedContent();
        $this->assertStringContainsString('Ali Traders', $csv);
        $this->assertStringContainsString('TXN99', $csv);
        $this->assertStringContainsString('Bounced', $csv);
        $this->assertStringContainsString('Waiting to clear', $csv);
    }

    public function test_a_receipt_can_be_opened_for_printing(): void
    {
        $customer = Customer::factory()->create(['name' => 'Ali Traders']);
        $this->delivered($customer, 2, 10);
        $rows = app(PaymentService::class)->collect($customer, 8000);

        $this->get(route('payments.receipt', $rows->first()->receipt))->assertInertia(fn (Assert $page) => $page
            ->component('payments/receipt')
            ->where('customer.name', 'Ali Traders')
            ->where('customer.balance', -3000)
            ->has('payments', 2) // the delivery, then the advance
            ->where('payments.1.kind', 'advance')
        );

        $this->get(route('payments.receipt', 'R000000-NOPE'))->assertNotFound();
    }

    public function test_saving_a_payment_offers_its_receipt(): void
    {
        $customer = Customer::factory()->create();
        $this->delivered($customer, 1);

        $this->post(route('payments.store'), ['customer_id' => $customer->id, 'amount' => 100])
            ->assertInertiaFlash('toast.action.url', route('payments.receipt', Payment::sole()->receipt));
    }

    public function test_vendors_are_paid_from_the_payments_section(): void
    {
        $manager = User::factory()->role(UserRole::Manager)->create();
        $vendor = Vendor::factory()->create(['name' => 'Malik Farms', 'opening_balance' => 50000]);
        Vendor::factory()->create(['name' => 'Paid Up Farms']);

        $this->actingAs($manager)
            ->from(route('vendor-payments.index'))
            ->post(route('vendor-payments.store', $vendor), ['amount' => 20000, 'method' => 'bank', 'reference' => 'IBFT-1'])
            ->assertRedirect(route('vendor-payments.index'));

        $this->assertSame('IBFT-1', VendorPayment::sole()->reference);
        $this->assertSame(30000.0, $vendor->fresh()->balance());

        $this->get(route('vendor-payments.index'))->assertInertia(fn (Assert $page) => $page
            ->component('payments/vendors')
            ->where('summary.payable', 30000)
            ->where('summary.vendors_owed', 1)
            ->where('summary.paid', 20000)
            ->where('vendors.0.name', 'Malik Farms')
            ->where('vendors.0.last_paid_on', today()->toDateString())
            ->has('payments.data', 1)
        );

        // The cashier may not pay vendors, and only the owner may remove a payment.
        $this->actingAs($this->cashier)->get(route('vendor-payments.index'))->assertForbidden();
        $this->actingAs($manager)->delete(route('vendor-payments.destroy', VendorPayment::sole()))->assertForbidden();

        $owner = User::factory()->create();
        $this->actingAs($owner)->delete(route('vendor-payments.destroy', VendorPayment::sole()))->assertRedirect();
        $this->assertSame(50000.0, $vendor->fresh()->balance());
    }

    public function test_customers_who_paid_today_are_marked_and_move_below_those_who_did_not(): void
    {
        $customers = collect(['First', 'Second', 'Third', 'Fourth'])->map(function (string $name, int $i) {
            $customer = Customer::factory()->create(['name' => $name, 'opening_balance' => $i === 0 ? 5000 : 0]);
            $customer->forceFill(['route_position' => $i + 1])->save();

            return $customer;
        });
        [$first, $second, $third, $fourth] = $customers->all();

        $this->delivered($first, 10, 40);  // 20,000
        $this->delivered($first, 3, 20);   // 10,000
        $this->delivered($first, 0, 60);   // 30,000, today
        $this->delivered($second, 2, 10);  // 5,000
        $this->delivered($third, 2, 10);
        $this->delivered($fourth, 2, 10);

        $names = fn (array $expected) => fn ($rows) => collect($rows)->pluck('customer.name')->all() === $expected;
        $payments = app(PaymentService::class);

        // Money of another day, and a cheque that bounced, are not "paid today".
        $payments->collect($third, 100, today()->subDay()->toDateString());
        $payments->bounce($payments->collect($fourth, 100, method: PaymentMethod::Cheque)->first()->receipt);

        $this->get(route('payments.index'))->assertInertia(fn (Assert $page) => $page
            ->where('outstanding', $names(['First', 'Second', 'Third', 'Fourth']))
            ->where('outstanding.0.paid_today', 0)
        );

        // One rupee is enough; it pays the oldest delivery. The second one pays everything.
        $payments->collect($second, 5000);
        $payments->collect($first, 1);

        $this->get(route('payments.index'))->assertInertia(fn (Assert $page) => $page
            ->where('outstanding', $names(['Third', 'Fourth', 'First', 'Second']))
            ->where('outstanding.0.paid_today', 0)
            ->where('outstanding.2.paid_today', 1)
            ->where('outstanding.2.opening_outstanding', 5000)
            ->where('outstanding.2.older', ['count' => 2, 'total_amount' => 30000, 'paid_amount' => 1, 'outstanding' => 29999])
            ->where('outstanding.2.today', ['count' => 1, 'total_amount' => 30000, 'paid_amount' => 0, 'outstanding' => 30000])
            ->where('outstanding.3.paid_today', 5000)
            ->where('outstanding.3.customer.balance', 0)
            // Paid up: still listed, but not counted as owing.
            ->where('summary.customers_owing', 3)
        );
    }
}
