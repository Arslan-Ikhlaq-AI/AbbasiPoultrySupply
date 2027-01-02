<?php

namespace Tests\Feature\Backup;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\SettlementKind;
use App\Models\Customer;
use App\Models\DaySettlement;
use App\Models\Expense;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\PurchasePlan;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vendor;
use App\Services\Backup\BackupExporter;
use App\Services\Backup\BackupFolder;
use App\Services\Backup\BackupImporter;
use App\Services\Backup\BackupTables;
use App\Services\OrderService;
use App\Services\PaymentService;
use App\Services\PurchasePlanService;
use App\Services\PurchaseService;
use App\Services\SettlementService;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * The day by day backup between two systems: the live site (the test
 * database) and the local copy on the office computer (a second database).
 * What is done on one side must arrive on the other exactly, through the day
 * folders on disk.
 */
class DayBackupTest extends TestCase
{
    use RefreshDatabase;

    private const LIVE = 'sqlite';

    private const LOCAL = 'office_copy';

    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2027-01-02 09:00');
        $this->folder = storage_path('framework/testing/backup-'.Str::random(10));

        // The office computer: its own, empty database with the same tables.
        config(['database.connections.'.self::LOCAL => [...config('database.connections.sqlite'), 'database' => ':memory:']]);
        Artisan::call('migrate', ['--database' => self::LOCAL, '--force' => true]);
    }

    protected function tearDown(): void
    {
        DB::setDefaultConnection(self::LIVE);
        DB::purge(self::LOCAL);
        File::deleteDirectory($this->folder);

        parent::tearDown();
    }

    public function test_everything_on_live_arrives_on_a_new_local_copy_with_the_same_numbers(): void
    {
        $this->workingDay();

        $result = $this->backup(self::LIVE);
        $this->assertSame(['2027-01-02'], array_column($result['days'], 'date'));
        $this->assertFileExists($this->folder.'/2027-01-02/manifest.json');
        $this->assertFileExists($this->folder.'/2027-01-02/orders.json');
        $this->assertFileExists($this->folder.'/2027-01-02/payments.json');
        $this->assertFileExists($this->folder.'/READ-ME.txt');

        // In the files a row points to another row by name, never by number.
        $order = json_decode(File::get($this->folder.'/2027-01-02/orders.json'), true)[0];
        $this->assertTrue(Str::isUuid($order['customer_id']));
        $this->assertStringNotContainsString('password', File::get($this->folder.'/2027-01-02/manifest.json'));

        $this->import(self::LOCAL);

        $this->assertSame($this->everything(self::LIVE), $this->everything(self::LOCAL));
        $this->assertGreaterThan(0, $this->on(self::LOCAL, fn () => Order::count()));
        // Who handed in what is kept by driver, and the drivers have the same numbers.
        $this->assertSame(
            DaySettlement::query()->sole()->handovers,
            $this->on(self::LOCAL, fn () => DaySettlement::query()->sole()->handovers),
        );
    }

    public function test_days_worked_on_the_local_copy_arrive_on_live(): void
    {
        $made = $this->workingDay();
        $this->backup(self::LIVE);
        $this->import(self::LOCAL);
        File::deleteDirectory($this->folder);

        // Two days without internet: all the work is done on the office computer.
        $this->on(self::LOCAL, function () use ($made): void {
            $this->travelTo('2027-01-03 10:00');
            $this->setSellingRates();
            $customer = Customer::query()->findOrFail($made['customer']->id);
            $customer->update(['area' => 'New market']);

            $order = app(OrderService::class)->create($customer, '2027-01-03', [['poultry_type' => PoultryType::Breeder, 'quantity' => 50, 'rate' => 300]]);
            app(OrderService::class)->deliver($order, [], 5000, PaymentMethod::Cash);
            Expense::factory()->create(['expense_date' => '2027-01-03']);

            $this->travelTo('2027-01-04 10:00');
            // An order that came from live is removed, and a payment is taken for an old delivery.
            Order::query()->findOrFail($made['waiting']->id)->delete();
            app(PaymentService::class)->collect($customer, 2000);
        });

        $result = $this->backup(self::LOCAL);
        // Only the days worked here: the day the copy was filled, and the two days after it.
        $this->assertSame(['2027-01-02', '2027-01-03', '2027-01-04'], array_column($result['days'], 'date'));
        $this->assertFileExists($this->folder.'/2027-01-04/deleted.json');

        $results = $this->import(self::LIVE);

        $this->assertSame($this->everything(self::LOCAL), $this->everything(self::LIVE));
        $this->assertNull(Order::query()->find($made['waiting']->id));
        $this->assertSame('New market', $made['customer']->fresh()->area);
        $this->assertSame(1, Order::query()->where('delivery_date', '2027-01-03')->count());
        $this->assertSame(1, $results['2027-01-04']['deleted'] > 0 ? 1 : 0);

        // The same folder again: nothing is added twice.
        $again = $this->import(self::LIVE);

        foreach ($again as $day) {
            $this->assertSame(0, $day['deleted']);

            foreach ($day['tables'] as $count) {
                $this->assertSame(0, $count['added'] + $count['updated']);
            }
        }

        $this->assertSame($this->everything(self::LOCAL), $this->everything(self::LIVE));
    }

    public function test_an_order_made_on_both_sides_with_the_same_number_keeps_both(): void
    {
        $made = $this->workingDay();
        $this->backup(self::LIVE);
        $this->import(self::LOCAL);
        File::deleteDirectory($this->folder);

        $this->travelTo('2027-01-03 10:00');
        $line = [['poultry_type' => PoultryType::Breeder, 'quantity' => 10, 'rate' => 300]];

        // Live got an order from the website meanwhile; the office made one too.
        $onLive = app(OrderService::class)->create($made['customer'], '2027-01-03', $line, 'From the website');
        $onLocal = $this->on(self::LOCAL, fn () => app(OrderService::class)->create(Customer::query()->findOrFail($made['customer']->id), '2027-01-03', $line, 'From the office'));
        $this->assertSame($onLive->id, $onLocal->id);

        $this->backup(self::LOCAL);
        $this->import(self::LIVE);

        $orders = Order::query()->where('delivery_date', '2027-01-03')->orderBy('id')->get();
        $this->assertSame(['From the website', 'From the office'], $orders->pluck('note')->all());
        $this->assertSame($onLive->id, $orders[0]->id);
        // The office order got a new number here, and its line came with it.
        $this->assertNotSame($onLocal->id, $orders[1]->id);
        $this->assertSame(1, OrderItem::query()->where('order_id', $orders[1]->id)->count());
        $this->assertSame(1, OrderItem::query()->where('order_id', $orders[0]->id)->count());
    }

    public function test_the_plan_of_one_day_made_on_both_sides_is_one_plan(): void
    {
        $made = $this->workingDay();
        $this->backup(self::LIVE);
        $this->import(self::LOCAL);
        File::deleteDirectory($this->folder);

        $this->travelTo('2027-01-05 08:00');
        // Somebody opened the plan of that day on live: an empty plan was made.
        app(PurchasePlanService::class)->forDate('2027-01-05');

        $this->on(self::LOCAL, function () use ($made): void {
            $plans = app(PurchasePlanService::class);
            $plans->addItem($plans->forDate('2027-01-05'), Vendor::query()->findOrFail($made['vendor']->id), PoultryType::Broiler, 120, 500);
        });

        $this->backup(self::LOCAL);
        $this->import(self::LIVE);

        $plan = PurchasePlan::query()->where('plan_date', '2027-01-05')->sole();
        $this->assertSame(1, $plan->items()->count());
        $this->assertSame('120.00', $plan->items()->sole()->quantity);
    }

    public function test_what_is_newer_here_is_kept(): void
    {
        $made = $this->workingDay();
        $this->backup(self::LIVE);
        $this->import(self::LOCAL);
        File::deleteDirectory($this->folder);

        $this->travelTo('2027-01-03 10:00');
        $this->on(self::LOCAL, fn () => Customer::query()->findOrFail($made['customer']->id)->update(['area' => 'Typed at the office']));
        $this->backup(self::LOCAL);

        // After that backup was made, the same customer was changed on live.
        $this->travelTo('2027-01-03 18:00');
        $made['customer']->update(['area' => 'Typed on live, later']);

        $results = $this->import(self::LIVE);

        $this->assertSame('Typed on live, later', $made['customer']->fresh()->area);
        $this->assertSame(1, $results['2027-01-03']['tables']['customers']['older']);
    }

    public function test_a_day_that_cannot_be_imported_saves_nothing(): void
    {
        $this->workingDay();
        $this->backup(self::LIVE);

        // A line whose order is not in the backup and not on the office computer.
        $file = $this->folder.'/2027-01-02/order_items.json';
        $lines = json_decode(File::get($file), true);
        $lines[0]['order_id'] = (string) Str::uuid();
        File::put($file, json_encode($lines));

        $this->on(self::LOCAL, function (): void {
            $this->artisan('backup:import', ['folder' => $this->folder])->assertFailed();

            $this->assertSame(0, Order::count());
            $this->assertSame(0, Customer::count());
            $this->assertSame(0, DB::table('backup_logs')->count());
        });
    }

    public function test_a_backup_of_a_newer_system_is_refused(): void
    {
        $this->expectExceptionMessage('newer version');

        app(BackupImporter::class)->check(['format' => BackupTables::FORMAT, 'schema' => '2099_01_01_000000_something_new']);
    }

    public function test_the_routine_backup_writes_the_days_since_the_last_one(): void
    {
        $this->workingDay();
        $exporter = app(BackupExporter::class);

        // The first one has everything.
        $this->assertNull($exporter->since());
        $this->artisan('backup:days', ['--folder' => $this->folder])->assertSuccessful();
        $this->assertSame(['2027-01-02'], app(BackupFolder::class)->dates($this->folder));

        $this->travelTo('2027-01-04 11:00');
        Expense::factory()->create(['expense_date' => '2027-01-04']);

        $this->assertSame('2027-01-02', $exporter->since());
        $this->artisan('backup:days', ['--folder' => $this->folder])->assertSuccessful();

        $this->assertSame(['2027-01-02', '2027-01-04'], app(BackupFolder::class)->dates($this->folder));
        $this->assertFileExists($this->folder.'/2027-01-04/expenses.json');
        $this->assertFileDoesNotExist($this->folder.'/2027-01-04/orders.json');
    }

    public function test_every_table_is_backed_up_or_left_out_on_purpose(): void
    {
        $known = [...BackupTables::names(), ...BackupTables::NOT_BACKED_UP];

        foreach (Schema::getTableListing(schemaQualified: false) as $table) {
            $this->assertContains($table, $known, "The table \"{$table}\" is new: add it to BackupTables::TABLES (with its refs) or to NOT_BACKED_UP.");
        }

        foreach (BackupTables::names() as $table) {
            $this->assertTrue(Schema::hasColumn($table, 'uuid'), "{$table} has no uuid column.");

            // Every link to another table must be known, or the import cannot renumber it.
            foreach (Schema::getForeignKeys($table) as $key) {
                $this->assertSame(
                    $key['foreign_table'],
                    BackupTables::refs($table)[$key['columns'][0]] ?? null,
                    "{$table}.{$key['columns'][0]} points to {$key['foreign_table']}: add it to the refs of {$table} in BackupTables.",
                );
            }

            foreach (BackupTables::refs($table) as $other) {
                $this->assertLessThanOrEqual(
                    array_search($table, BackupTables::names(), true),
                    array_search($other, BackupTables::names(), true),
                    "{$other} must come before {$table} in BackupTables::TABLES.",
                );
            }
        }
    }

    public function test_a_copied_row_gets_its_own_name(): void
    {
        $customer = Customer::factory()->create();
        $payment = app(PaymentService::class)->collect($customer, 500)->first();
        $copy = $payment->replicate();
        $copy->save();

        $names = DB::table('payments')->pluck('uuid');
        $this->assertCount(2, $names->unique());
        $this->assertTrue(Str::isUuid($names[0]));
        // Not part of what pages and the API are given.
        $this->assertArrayNotHasKey('uuid', $payment->fresh()->toArray());
    }

    /**
     * One working day through the services the pages use: rates, plan, pickup,
     * orders, delivery with cash, a payment, an expense, paying a vendor and
     * closing the drivers' day.
     *
     * @return array{customer: Customer, vendor: Vendor, waiting: Order, trip: Trip}
     */
    private function workingDay(): array
    {
        $today = today()->toDateString();
        $owner = User::factory()->create();
        $plans = app(PurchasePlanService::class);
        $orders = app(OrderService::class);

        $this->setSellingRates($today);
        $vendor = Vendor::factory()->create();
        $trip = Trip::factory()->create();
        $customer = Customer::factory()->create(['usual_driver_id' => $trip->driver_id]);
        $other = Customer::factory()->create();

        $pickup = $plans->addItem($plans->forDate($today), $vendor, PoultryType::Broiler, 400, 520, $trip);
        $plans->collect($pickup, 400, $owner);

        $first = $orders->create($customer, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 200, 'rate' => 560]], by: $owner);
        $waiting = $orders->create($other, $today, [['poultry_type' => PoultryType::Broiler, 'quantity' => 80, 'rate' => 560]], by: $owner);
        $orders->assign([$first], $trip, $owner);
        $orders->deliver($first->fresh(), [], 50000, PaymentMethod::Cash, $owner);

        app(PaymentService::class)->collect($customer, 10000, by: $owner);
        app(PurchaseService::class)->payVendor($vendor, 100000, $today, by: $owner);
        Expense::factory()->create(['expense_date' => $today, 'driver_id' => $trip->driver_id]);
        app(SettlementService::class)->settle(SettlementKind::Driver, $today, $owner, [$trip->driver_id => 50000]);

        $this->assertGreaterThan(0, Payment::count());
        $this->assertGreaterThan(0, PurchasePlanItem::count());

        return ['customer' => $customer, 'vendor' => $vendor, 'waiting' => $waiting, 'trip' => $trip];
    }

    /** @return array{days: list<array{date: string}>} */
    private function backup(string $system): array
    {
        return $this->on($system, fn () => app(BackupExporter::class)->export($this->folder, app(BackupExporter::class)->since()));
    }

    /**
     * Import every day of the folder into a system, oldest first.
     *
     * @return array<string, array{tables: array<string, array<string, int>>, deleted: int, warnings: list<string>}>
     */
    private function import(string $system): array
    {
        return $this->on($system, function (): array {
            $folder = app(BackupFolder::class);
            $importer = app(BackupImporter::class);
            $results = [];

            foreach ($folder->days($this->folder) as $date => $path) {
                $day = $folder->readDay($path);
                $importer->check($day['manifest']);
                $results[$date] = $importer->import($day['tables'], $day['deleted']);
                $importer->log($date, $importer->changed($results[$date]));
            }

            return $results;
        });
    }

    /**
     * Every backed-up row of a system, by name: numbers, links and values.
     *
     * @return array<string, array<string, array<string, mixed>>>
     */
    private function everything(string $system): array
    {
        return $this->on($system, function (): array {
            $all = [];

            foreach (BackupTables::names() as $table) {
                $all[$table] = DB::table($table)->orderBy('uuid')->get()
                    ->mapWithKeys(function (object $row) use ($table): array {
                        $row = array_diff_key((array) $row, array_flip(BackupTables::skipped($table)));

                        if ($table === 'activity_logs') {
                            // A line about a row that was deleted points to nothing on either side.
                            unset($row['subject_id']);
                        }

                        return [$row['uuid'] => array_map(fn (mixed $value): mixed => is_numeric($value) ? (float) $value : $value, $row)];
                    })
                    ->all();
            }

            return $all;
        });
    }

    /**
     * Do something as one of the two systems.
     *
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function on(string $system, Closure $work): mixed
    {
        $before = DB::getDefaultConnection();
        DB::setDefaultConnection($system);

        try {
            return $work();
        } finally {
            DB::setDefaultConnection($before);
        }
    }
}
