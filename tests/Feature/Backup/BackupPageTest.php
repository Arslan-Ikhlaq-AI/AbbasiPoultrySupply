<?php

namespace Tests\Feature\Backup;

use App\Enums\PoultryType;
use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Order;
use App\Models\User;
use App\Services\Backup\BackupExporter;
use App\Services\Backup\BackupFolder;
use App\Services\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;
use ZipArchive;

/**
 * The Backup & import page: the owner saves the days into the backup folder,
 * downloads them as one zip file, and puts a backup folder into the system.
 */
class BackupPageTest extends TestCase
{
    use RefreshDatabase;

    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2027-01-02 09:00');
        $this->folder = storage_path('framework/testing/backup-'.Str::random(10));
        config(['backup.folder' => $this->folder]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->folder);

        parent::tearDown();
    }

    private function order(): Order
    {
        return app(OrderService::class)->create(Customer::factory()->create(), today()->toDateString(), [['poultry_type' => PoultryType::Breeder, 'quantity' => 30, 'rate' => 400]]);
    }

    public function test_only_the_owner_opens_the_page(): void
    {
        $this->actingAs(User::factory()->create())
            ->get('/backup')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('backup/index')
                ->where('local', false)
                ->where('folder', $this->folder)
                ->where('since', null)
                ->has('tables', 24)
                ->has('logs', 0));

        $this->actingAs(User::factory()->role(UserRole::Manager)->create())->get('/backup')->assertForbidden();
        $this->actingAs(User::factory()->role(UserRole::Manager)->create())->postJson('/backup/import', [])->assertForbidden();
    }

    public function test_the_local_copy_says_so_on_every_page(): void
    {
        config(['backup.local' => true]);

        $this->actingAs(User::factory()->create())
            ->get('/backup')
            ->assertInertia(fn (Assert $page) => $page->where('local', true)->where('localCopy', true)->where('everyMinutes', 15));
    }

    public function test_the_days_are_saved_into_the_backup_folder(): void
    {
        $this->order();

        $this->actingAs(User::factory()->create())->post('/backup', ['range' => 'new'])->assertRedirect('/backup');

        $this->assertFileExists($this->folder.'/2027-01-02/manifest.json');
        $this->assertFileExists($this->folder.'/2027-01-02/orders.json');
        $this->assertSame(1, DB::table('backup_logs')->where('kind', 'backup')->count());

        $this->get('/backup')->assertInertia(fn (Assert $page) => $page
            ->where('since', '2027-01-02')
            ->where('logs.0.kind', 'backup')
            ->where('logs.0.days', 1));
    }

    public function test_the_days_come_down_as_one_zip_file(): void
    {
        $this->order();

        $response = $this->actingAs(User::factory()->create())->get('/backup/download?range=all')->assertOk();
        $this->assertStringContainsString('AbbasiBackup-2027-01-02-to-2027-01-02.zip', (string) $response->headers->get('content-disposition'));

        $zip = new ZipArchive;
        $this->assertTrue($zip->open($response->baseResponse->getFile()->getPathname()));
        $this->assertNotFalse($zip->locateName('AbbasiBackup/2027-01-02/manifest.json'));
        $this->assertNotFalse($zip->locateName('AbbasiBackup/2027-01-02/orders.json'));
        $this->assertNotFalse($zip->locateName('AbbasiBackup/READ-ME.txt'));
        $zip->close();

        // Days with nothing in them: no empty file, a message instead.
        $this->get('/backup/download?range=days&from=2026-01-01&to=2026-01-02')->assertRedirect('/backup');
    }

    public function test_a_day_folder_is_imported_through_the_page(): void
    {
        $owner = User::factory()->create();
        $order = $this->order();
        app(BackupExporter::class)->export($this->folder, log: false);
        $day = app(BackupFolder::class)->readDay($this->folder.'/2027-01-02');

        // The order is lost here (as on another system that never had it).
        $order->delete();
        $this->assertSame(0, Order::count());

        $this->actingAs($owner)
            ->postJson('/backup/import', ['date' => '2027-01-02', ...$day, 'last' => true])
            ->assertOk()
            ->assertJsonPath('tables.orders.added', 1)
            ->assertJsonPath('tables.order_items.added', 1)
            ->assertJsonPath('tables.customers.same', 1)
            ->assertJsonPath('deleted', 0);

        $this->assertSame($order->id, Order::sole()->id);
        $this->assertSame(1, DB::table('backup_logs')->where('kind', 'import')->where('rows', 2)->count());

        // Again: nothing is added twice.
        $this->postJson('/backup/import', ['date' => '2027-01-02', ...$day])
            ->assertOk()
            ->assertJsonPath('tables.orders.added', 0)
            ->assertJsonPath('tables.orders.same', 1);
        $this->assertSame(1, Order::count());
    }

    public function test_files_that_are_not_a_backup_are_refused(): void
    {
        $this->actingAs(User::factory()->create());
        $manifest = ['format' => 1, 'schema' => (string) DB::table('migrations')->max('migration')];

        $this->postJson('/backup/import', ['date' => '2027-01-02', 'manifest' => ['format' => 99], 'tables' => []])->assertUnprocessable();
        $this->postJson('/backup/import', ['date' => '2027-01-02', 'manifest' => $manifest, 'tables' => ['sessions' => [['id' => 1]]]])->assertUnprocessable();
        $this->postJson('/backup/import', ['date' => '2027-01-02', 'manifest' => $manifest, 'tables' => ['orders' => [['id' => 1]]]])->assertUnprocessable();
        $this->postJson('/backup/import', ['date' => 'yesterday', 'manifest' => $manifest, 'tables' => []])->assertUnprocessable();

        $this->assertSame(0, Order::count());
    }

    public function test_the_live_system_does_not_save_the_days_by_itself(): void
    {
        // Only the local copy does (LOCAL_COPY=true, see routes/console.php).
        $this->assertFalse(collect(Schedule::events())->contains(fn ($event): bool => str_contains((string) $event->command, 'backup:days')));
    }
}
