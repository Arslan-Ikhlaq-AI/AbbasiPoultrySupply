<?php

namespace Database\Seeders;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\RateSource;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\DailyRate;
use App\Models\Driver;
use App\Models\Order;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Vendor;
use App\Services\OrderService;
use App\Services\PaymentService;
use App\Services\PurchasePlanService;
use App\Services\PurchaseService;
use App\Services\StockService;
use App\Services\TripService;
use App\Services\WhatsApp\InboundMessageHandler;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Date;

/**
 * OPTIONAL demo data: one complete working day (and yesterday), so every page
 * has something real to show. Everything goes through the same services the
 * app uses, so stock, balances and reports all agree.
 *
 * Only load it into a database you don't mind filling:
 *   php artisan db:seed --class=DemoDataSeeder
 *
 * Demo logins (password: "password"):
 *   manager@abbasipoultrysupply.com   Manager
 *   munshi@abbasipoultrysupply.com    Accountant (Munshi)
 *   driver@abbasipoultrysupply.com    Driver (also works in the mobile API)
 */
class DemoDataSeeder extends Seeder
{
    public function run(
        PurchasePlanService $plans,
        OrderService $orders,
        PaymentService $payments,
        PurchaseService $purchases,
        StockService $stock,
        TripService $trips,
        InboundMessageHandler $whatsapp,
    ): void {
        if (Order::query()->exists()) {
            $this->command->warn('There are already orders in this database. Demo data was not added again.');

            return;
        }

        $this->call(DemoPurchasingSeeder::class);

        $today = today()->toDateString();
        $yesterday = today()->subDay()->toDateString();

        // --- Staff -------------------------------------------------------
        $staff = fn (string $name, string $email, UserRole $role, ?string $phone = null) => User::updateOrCreate(
            ['email' => $email],
            ['name' => $name, 'password' => 'password', 'role' => $role, 'phone' => $phone, 'email_verified_at' => now()],
        );

        $manager = $staff('Usman Manager', 'manager@abbasipoultrysupply.com', UserRole::Manager);
        $munshi = $staff('Munshi Aslam', 'munshi@abbasipoultrysupply.com', UserRole::Accountant);
        $munshi->update(['app_access' => true]); // can use the mobile app
        $driverLogin = $staff('Bilal Ahmed', 'driver@abbasipoultrysupply.com', UserRole::Driver, '923014440001');

        // --- Drivers and vehicles ----------------------------------------
        $bilal = Driver::updateOrCreate(['phone' => '923014440001'], ['name' => 'Bilal Ahmed', 'user_id' => $driverLogin->id]);
        $hamza = Driver::updateOrCreate(['phone' => '923014440002'], ['name' => 'Hamza Ali']);
        $shehzore = Vehicle::updateOrCreate(['plate_number' => 'LEA-1234'], ['name' => 'Shehzore 1', 'capacity_kg' => 2500]);
        $mazda = Vehicle::updateOrCreate(['plate_number' => 'LEC-5678'], ['name' => 'Mazda 2', 'capacity_kg' => 4000]);

        // --- Vendors: a broker for breeder and layer -----------------------
        $vendors = Vendor::query()->orderBy('id')->get();
        $broker = Vendor::updateOrCreate(['phone' => '923001110020'], [
            'name' => 'Haji Rafiq (Broker)', 'kind' => 'broker', 'contact_person' => 'Haji Rafiq', 'location' => 'Tollinton Market',
        ]);

        // Rates given on a day settle the next day (set by the model).
        foreach ([$yesterday, $today] as $date) {
            DailyRate::updateOrCreate(
                ['vendor_id' => $broker->id, 'rate_date' => $date, 'poultry_type' => PoultryType::Breeder],
                ['rate' => 405, 'source' => RateSource::Manual],
            );
            DailyRate::updateOrCreate(
                ['vendor_id' => $broker->id, 'rate_date' => $date, 'poultry_type' => PoultryType::Layer],
                ['rate' => 340, 'source' => RateSource::Manual],
            );
        }

        $cheapest = fn (string $date) => DailyRate::query()
            ->settlingOn($date)->where('poultry_type', PoultryType::Broiler)->orderBy('rate')->with('vendor')->first();

        // --- Customers ---------------------------------------------------
        $customers = collect([
            ['City Broast Centre', '923214440001', 'Johar Town', 'Shop 12, Main Boulevard', 25000, 300000],
            ['Royal Caterers', '923214440002', 'Gulberg', '45-B, Main Market', 0, 500000],
            ['Grill House', '923214440003', 'DHA Phase 5', 'Commercial Area, Street 3', 0, 150000],
            ['Al-Madina Hotel', '923214440004', 'Anarkali', 'Near Lohari Gate', 12000, null],
            ['Fresh Mart Superstore', '923214440005', 'Model Town', 'Link Road', 0, 200000],
        ])->map(fn ($c) => Customer::updateOrCreate(['phone' => $c[1]], [
            'name' => $c[0], 'area' => $c[2], 'address' => $c[3], 'opening_balance' => $c[4], 'credit_limit' => $c[5],
        ]));

        foreach (PoultryType::cases() as $type) {
            foreach ([$yesterday, $today] as $date) {
                $orders->setSellingRate($type, $date, match ($type) {
                    PoultryType::Broiler => 560,
                    PoultryType::Breeder => 450,
                    PoultryType::Layer => 400,
                }, $manager);
            }
        }

        // --- Yesterday: fully delivered, partly paid ---------------------
        // (The clock is moved back so deliveries, payments and stock carry yesterday's date.)
        Date::setTestNow(today()->subDay()->setTime(14, 0));

        $yTrip = $trips->create($yesterday, $bilal, $shehzore, by: $manager);
        $yPlan = $plans->forDate($yesterday);
        $yVendor = $cheapest($yesterday)->vendor ?? $vendors->firstOrFail();
        $yPickup = $plans->addItem($yPlan, $yVendor, PoultryType::Broiler, 600, null, $yTrip);
        $plans->confirm($yPlan, $manager);
        $plans->send($yPlan, $manager);
        $plans->collect($yPickup, 600, $driverLogin);

        $yOrders = [
            [$customers[0], 250, 80000],
            [$customers[1], 200, 0],
            [$customers[3], 140, 78400],
        ];

        foreach ($yOrders as [$customer, $kg, $cash]) {
            $order = $orders->create($customer, $yesterday, [['poultry_type' => PoultryType::Broiler, 'quantity' => $kg]], by: $manager);
            $orders->assign([$order], $yTrip, $manager);
            $orders->send([$order->fresh()], $manager);
            $orders->deliver($order->fresh(), [], $cash, PaymentMethod::Cash, $driverLogin);
        }

        // 600 collected - 590 delivered: the last 10 kg is weight loss.
        $stock->settleTrip($yTrip, PoultryType::Broiler, 'loss', $manager, 'Weight loss on the road');

        // --- A special purchase straight into the warehouse --------------
        $purchases->stock($broker, PoultryType::Breeder, 400, 405, $yesterday, 'Stock for the weekend', $manager);
        $purchases->stock($broker, PoultryType::Layer, 150, 340, $yesterday, null, $manager);
        $purchases->payVendor($yVendor, 200000, $yesterday, PaymentMethod::Bank, 'Part payment', $manager);

        Date::setTestNow();

        // --- Today -------------------------------------------------------
        // The Munshi collects part of yesterday's money this morning.
        $payments->collect($customers[1], 60000, $today, PaymentMethod::Cash, $munshi, note: 'Collected at the shop');
        $payments->collect($customers[0], 30000, $today, PaymentMethod::Online, $munshi);

        $tripA = $trips->create($today, $bilal, $shehzore, by: $manager);
        $tripB = $trips->create($today, $hamza, $mazda, by: $manager);

        // 500 kg of broiler split between the two cheapest vendors.
        // Today's buying uses the rates that settle today (given yesterday).
        $todayRates = DailyRate::query()->settlingOn($today)->where('poultry_type', PoultryType::Broiler)
            ->orderBy('rate')->with('vendor')->limit(2)->get();
        $plan = $plans->forDate($today);
        $pickups = [];

        foreach ($todayRates as $i => $rate) {
            $rate->update(['is_selected' => true]);
            $pickups[] = $plans->addItem($plan, $rate->vendor, PoultryType::Broiler, $i === 0 ? 300 : 200, null, $i === 0 ? $tripA : $tripB);
        }

        $plans->confirm($plan, $manager);
        $plans->send($plan, $manager);

        if (isset($pickups[0])) {
            $plans->collect($pickups[0], 298, $driverLogin);
        }

        // Orders typed in by the office ...
        $a = $orders->create($customers[0], $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 160]], by: $manager);
        $b = $orders->create($customers[2], $today, [
            ['poultry_type' => PoultryType::Broiler, 'quantity' => 120],
            ['poultry_type' => PoultryType::Layer, 'quantity' => 40],
        ], 'Before 11am', by: $manager);
        $c = $orders->create($customers[3], $today, [['poultry_type' => PoultryType::Breeder, 'quantity' => 80]], by: $manager);

        $orders->assign([$a, $b], $tripA, $manager);
        $orders->assign([$c], $tripB, $manager);
        $orders->send([$a->fresh(), $b->fresh()], $manager);

        // One delivery is already done, with part of the money taken on the spot.
        $orders->deliver($a->fresh(), [$a->items()->value('id') => 158.5], 50000, PaymentMethod::Cash, $driverLogin);

        // ... and orders arriving on WhatsApp, through the real message handler.
        $messages = [
            ['923214440002', "ORDER BROILER 5 MAUND\nORDER BREEDER 40 KG", 'Royal Caterers', '07:40'],
            ['923214440005', 'Order 150 kg bhej dein', 'Fresh Mart', '08:05'],          // no type: needs checking
            ['923334445556', 'ORDER LAYER 25', 'Bismillah Chicken Shop', '08:20'],      // new customer
            ['923001110020', "BREEDER 402\nLAYER 338", 'Haji Rafiq', '08:30'],            // broker updates two rates
        ];

        foreach ($messages as $n => [$from, $text, $name, $time]) {
            $whatsapp->handle(
                from: $from,
                body: $text,
                waMessageId: 'demo-full-'.today()->format('Ymd').'-'.$n,
                sentAt: today()->setTimeFromTimeString($time),
                contactName: $name,
            );
        }

        $this->command->info('Demo data added. Log in as manager@, munshi@ or driver@abbasipoultrysupply.com with the password "password".');
    }
}
