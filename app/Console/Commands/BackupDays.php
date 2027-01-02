<?php

namespace App\Console\Commands;

use App\Services\Backup\BackupExporter;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * The day by day backup into the backup folder: one folder per day with the
 * rates, plan, orders, trips, payments, expenses ... of that day. On the local
 * copy it runs by itself every few minutes (see routes/console.php).
 *
 * With no dates it writes the days since the last backup, today included.
 */
#[Signature('backup:days
    {--from= : First day to write (Y-m-d)}
    {--to= : Last day to write (Y-m-d); today when left out}
    {--all : Write every day there is}
    {--folder= : Another main folder than the one in the settings}')]
#[Description('Write the day by day backup into the backup folder')]
class BackupDays extends Command
{
    public function handle(BackupExporter $exporter): int
    {
        foreach (['from', 'to'] as $option) {
            if ($this->option($option) !== null && ! preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $this->option($option))) {
                $this->error("--{$option} must be a date like 2027-01-02.");

                return self::FAILURE;
            }
        }

        $folder = (string) ($this->option('folder') ?: config('backup.folder'));
        $from = $this->option('all') ? null : ($this->option('from') ?: $exporter->since());

        $result = $exporter->export($folder, $from, $this->option('to') ?: null);

        foreach ($result['days'] as $day) {
            $this->line(sprintf('  %s  %d rows%s', $day['date'], $day['rows'], $day['deleted'] > 0 ? ", {$day['deleted']} deleted" : ''));
        }

        $this->info(sprintf('Backup saved: %d day(s), %d rows, in %s', count($result['days']), $result['rows'], $folder));

        return self::SUCCESS;
    }
}
