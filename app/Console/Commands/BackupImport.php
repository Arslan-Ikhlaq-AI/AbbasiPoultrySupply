<?php

namespace App\Console\Commands;

use App\Exceptions\BusinessRuleException;
use App\Services\Backup\BackupFolder;
use App\Services\Backup\BackupImporter;
use App\Services\Backup\BackupTables;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Import a backup folder from disk: the main folder (every day in it, oldest
 * first) or one day folder. The same as "Backup & import" in the browser; used
 * to fill a new local copy from the live system.
 */
#[Signature('backup:import
    {folder : The main backup folder, or one day folder}
    {--from= : Only the days from this date (Y-m-d)}
    {--to= : Only the days up to this date (Y-m-d)}')]
#[Description('Import a day by day backup folder into this system')]
class BackupImport extends Command
{
    public function handle(BackupFolder $folder, BackupImporter $importer): int
    {
        $days = $folder->days((string) $this->argument('folder'));

        if ($this->option('from')) {
            $days = array_filter($days, fn (string $date): bool => $date >= $this->option('from'), ARRAY_FILTER_USE_KEY);
        }

        if ($this->option('to')) {
            $days = array_filter($days, fn (string $date): bool => $date <= $this->option('to'), ARRAY_FILTER_USE_KEY);
        }

        if ($days === []) {
            $this->error('No day folders found in '.$this->argument('folder').'. A day folder is called like 2027-01-02 and has a manifest.json inside.');

            return self::FAILURE;
        }

        foreach ($days as $date => $path) {
            try {
                $day = $folder->readDay($path);
                $importer->check($day['manifest']);
                $result = $importer->import($day['tables'], $day['deleted']);
                $importer->log($date, $importer->changed($result), $day['manifest']['made_on'] ?? null);
            } catch (BusinessRuleException $e) {
                $this->error("{$date}: {$e->getMessage()}");
                $this->error('Stopped here. Nothing of this day was saved; the days before it are in.');

                return self::FAILURE;
            }

            $added = array_sum(array_column($result['tables'], 'added'));
            $updated = array_sum(array_column($result['tables'], 'updated'));
            $this->line(sprintf('  %s  %d added, %d changed, %d deleted', $date, $added, $updated, $result['deleted']));

            foreach ($result['tables'] as $table => $count) {
                if ($count['added'] + $count['updated'] > 0) {
                    $this->line(sprintf('      %-34s +%d  ~%d', BackupTables::label($table), $count['added'], $count['updated']));
                }
            }

            foreach ($result['warnings'] as $warning) {
                $this->warn('      '.$warning);
            }
        }

        $this->info(sprintf('Imported %d day(s).', count($days)));

        return self::SUCCESS;
    }
}
