<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

/**
 * Daily backup of the database into storage/app/backups (scheduled at 02:00).
 * SQLite: a consistent copy of the file. MySQL/MariaDB: a mysqldump.
 * Old backups are deleted after `--keep` days.
 */
#[Signature('app:backup {--keep=14 : Number of days to keep old backups}')]
#[Description('Back up the database to storage/app/backups')]
class BackupDatabase extends Command
{
    public function handle(): int
    {
        $directory = storage_path('app/backups');
        File::ensureDirectoryExists($directory);

        $connection = DB::connection();
        $driver = $connection->getDriverName();
        $stamp = now()->format('Y-m-d_His');

        if ($driver === 'sqlite') {
            $target = "{$directory}/backup-{$stamp}.sqlite";
            // VACUUM INTO writes a clean, consistent copy even while the app is in use.
            $connection->statement('VACUUM INTO ?', [$target]);
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            $target = "{$directory}/backup-{$stamp}.sql";
            $config = $connection->getConfig();

            $result = Process::env(['MYSQL_PWD' => (string) ($config['password'] ?? '')])->run([
                'mysqldump',
                '--single-transaction',
                '--host='.($config['host'] ?? '127.0.0.1'),
                '--port='.($config['port'] ?? 3306),
                '--user='.($config['username'] ?? 'root'),
                '--result-file='.$target,
                (string) $config['database'],
            ]);

            if ($result->failed()) {
                $this->error('Backup failed: '.trim($result->errorOutput()));

                return self::FAILURE;
            }
        } else {
            $this->error("Backups are not set up for the \"{$driver}\" database.");

            return self::FAILURE;
        }

        $cutoff = now()->subDays(max(1, (int) $this->option('keep')))->getTimestamp();

        foreach (File::files($directory) as $file) {
            if (str_starts_with($file->getFilename(), 'backup-') && $file->getMTime() < $cutoff) {
                File::delete($file->getPathname());
            }
        }

        $this->info('Backup saved: '.$target);

        return self::SUCCESS;
    }
}
