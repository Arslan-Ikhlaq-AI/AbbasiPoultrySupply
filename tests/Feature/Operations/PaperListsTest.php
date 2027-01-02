<?php

namespace Tests\Feature\Operations;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\CollectionService;
use App\Services\DriverSheetService;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** The driver's and the Munshi's lists of a day as PDFs, for when there is no internet. */
class PaperListsTest extends TestCase
{
    use RefreshDatabase;

    private const DAY = '2026-12-17';

    private User $office;

    private Driver $bilal;

    private Customer $shop;

    private Trip $trip;

    /** Shop owes Rs 5,000 from before and waits for 100 kg of broiler from Bilal; Cafe's order has no driver. */
    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(self::DAY.' 08:00');
        $this->setSellingRates(self::DAY);
        $this->office = User::factory()->create();
        $this->bilal = Driver::factory()->create(['name' => 'Bilal', 'user_id' => User::factory()->role(UserRole::Driver)->create()->id]);
        $this->shop = Customer::factory()->create(['name' => 'Shop', 'address' => 'Main Bazaar', 'opening_balance' => 5000]);
        Customer::factory()->create(['name' => 'Old', 'opening_balance' => 700]);
        $this->trip = Trip::factory()->create(['trip_date' => self::DAY, 'driver_id' => $this->bilal->id]);

        $this->order($this->shop, $this->trip);
        $this->order(Customer::factory()->create(['name' => 'Cafe']));

        $plans = app(PurchasePlanService::class);
        $plan = $plans->forDate(self::DAY);
        $plans->addItem($plan, Vendor::factory()->create(['name' => 'Al-Noor']), PoultryType::Broiler, 200, 500, $this->trip);
        $this->actingAs($this->office);
    }

    private function order(Customer $customer, ?Trip $trip = null): Order
    {
        $order = app(OrderService::class)->create($customer, self::DAY, [['poultry_type' => PoultryType::Broiler, 'quantity' => 100, 'rate' => 560]]);

        if ($trip !== null) {
            $order->update(['trip_id' => $trip->id, 'stop_number' => 1, 'sent_at' => now()]);
        }

        return $order;
    }

    public function test_the_driver_list_has_every_vendor_and_customer_of_the_day(): void
    {
        $day = app(DriverSheetService::class)->day(self::DAY);

        $this->assertCount(1, $day['trips']);
        $this->assertSame(['Al-Noor'], array_column(array_column($day['trips'][0]['pickups'], 'vendor'), 'name'));
        $this->assertSame(['Shop'], array_column(array_column($day['trips'][0]['deliveries'], 'customer'), 'name'));
        $this->assertSame(56000.0, $day['trips'][0]['summary']['to_take']);
        $this->assertSame(['Cafe'], array_column(array_column($day['waiting']['deliveries'], 'customer'), 'name'));

        $html = view('pdf.driver-sheets', $day)->render();

        foreach (['Bilal', 'Al-Noor', 'Shop', 'Main Bazaar', '2.5 maund (95 kg)', 'Rs 56,000', 'Cafe'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        // Drivers see quantities from the vendor, not what we pay for them.
        $this->assertStringNotContainsString('20,000/maund', $html);
    }

    public function test_an_ended_trip_stays_in_the_list(): void
    {
        $this->trip->update(['ended_at' => now()]);

        $this->assertCount(1, app(DriverSheetService::class)->day(self::DAY)['trips']);
    }

    public function test_a_driver_only_gets_their_own_trips_and_what_was_sent(): void
    {
        Trip::factory()->create(['trip_date' => self::DAY]);
        $this->order(Customer::factory()->create(['name' => 'Secret']))->update(['trip_id' => $this->trip->id]);

        $mine = app(DriverSheetService::class)->forDriver($this->bilal, self::DAY);

        $this->assertSame([$this->trip->id], array_column(array_column($mine['trips'], 'trip'), 'id'));
        $this->assertSame(['Shop'], array_column(array_column($mine['trips'][0]['deliveries'], 'customer'), 'name'));
        $this->assertSame([], $mine['waiting']['deliveries']);
    }

    public function test_the_munshi_list_has_the_orders_of_the_day_and_what_was_owed_before(): void
    {
        $sheet = app(CollectionService::class)->sheet(self::DAY);

        $this->assertSame([], $sheet['delivered']);
        $this->assertEqualsCanonicalizing(['Shop', 'Cafe'], array_column(array_column($sheet['coming'], 'customer'), 'name'));
        $this->assertSame(['Old'], array_column(array_column($sheet['others'], 'customer'), 'name'));
        $this->assertSame(112000.0, $sheet['totals']['expected']);
        $this->assertSame(5000.0, $sheet['totals']['coming_outstanding']);
        $this->assertSame(700.0, $sheet['totals']['others_outstanding']);

        $html = view('pdf.collections', $sheet)->render();

        foreach (['Shop', 'Rs 5,000', 'Rs 56,000', 'Rs 61,000', 'Bilal'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
    }

    public function test_a_delivered_order_moves_to_the_delivered_part(): void
    {
        $order = Order::query()->where('customer_id', $this->shop->id)->firstOrFail();
        app(OrderService::class)->deliver($order, [], 20000, by: $this->office);

        $sheet = app(CollectionService::class)->sheet(self::DAY);

        $this->assertSame(['Shop'], array_column(array_column($sheet['delivered'], 'customer'), 'name'));
        $this->assertSame(['Cafe'], array_column(array_column($sheet['coming'], 'customer'), 'name'));
        $this->assertSame(20000.0, $sheet['delivered'][0]['day']['paid_driver']);
        $this->assertStringContainsString('Rs 36,000', view('pdf.collections', $sheet)->render());
    }

    public function test_the_pdfs_download_in_both_languages_and_on_an_empty_day(): void
    {
        foreach (['assignments.pdf', 'collections.pdf'] as $route) {
            foreach ([['en', self::DAY], ['ur', self::DAY], ['en', '2026-10-01']] as [$locale, $date]) {
                $response = $this->withUnencryptedCookie('locale', $locale)->get(route($route, ['date' => $date]));
                $response->assertOk()->assertHeader('Content-Type', 'application/pdf');
                $this->assertStringStartsWith('%PDF', (string) $response->getContent());
            }
        }
    }

    public function test_who_may_download_them(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create());
        $this->get(route('collections.pdf', ['date' => self::DAY]))->assertOk();
        $this->assertNotSame(200, $this->get(route('assignments.pdf'))->getStatusCode());

        $this->actingAs($this->bilal->user);
        $this->get(route('driver.pdf', ['date' => self::DAY]))->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get(route('assignments.pdf'))->assertRedirect(route('driver.index'));
        $this->get(route('collections.pdf'))->assertRedirect(route('driver.index'));
    }
}
