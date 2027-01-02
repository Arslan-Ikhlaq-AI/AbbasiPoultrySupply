<?php

namespace App\Services\Backup;

use App\Exceptions\BusinessRuleException;
use Illuminate\Support\Facades\File;
use JsonException;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use ZipArchive;

/**
 * The backup on disk: one main folder with a folder per day inside it.
 *
 *   AbbasiBackup/
 *     2027-01-02/
 *       manifest.json     what this day holds, and which system made it
 *       orders.json       one file per kind of row (orders, payments, trips, ...)
 *       deleted.json      rows that were deleted on this day
 *     2027-01-03/
 *       ...
 */
class BackupFolder
{
    private const DAY = '/^\d{4}-\d{2}-\d{2}$/';

    private const JSON = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR;

    /**
     * @param  array<string, list<array<string, mixed>>>  $tables
     * @param  list<array{table: string, uuid: string}>  $deleted
     * @param  array<string, mixed>  $manifest
     */
    public function writeDay(string $folder, string $date, array $tables, array $deleted, array $manifest): void
    {
        $path = $this->dayPath($folder, $date);
        File::ensureDirectoryExists($path);

        // Without its manifest a day is not finished: nobody imports a half-written one.
        File::delete($path.DIRECTORY_SEPARATOR.'manifest.json');

        $keep = ['manifest.json'];

        foreach ($tables as $table => $rows) {
            if ($rows !== []) {
                $this->put($path, $keep[] = $table.'.json', $this->lines($rows));
            }
        }

        if ($deleted !== []) {
            $this->put($path, $keep[] = 'deleted.json', $this->lines($deleted));
        }

        // Files of an earlier backup of this day that it no longer has.
        foreach (File::files($path) as $file) {
            if ($file->getExtension() === 'json' && ! in_array($file->getFilename(), $keep, true)) {
                File::delete($file->getPathname());
            }
        }

        $this->put($path, 'manifest.json', json_encode($manifest, self::JSON | JSON_PRETTY_PRINT)."\n");
    }

    /** A day that has nothing (any more): its files go, and the folder when it is empty. */
    public function removeDay(string $folder, string $date): void
    {
        $path = $this->dayPath($folder, $date);

        if (! File::isDirectory($path)) {
            return;
        }

        File::delete(File::glob($path.DIRECTORY_SEPARATOR.'*.json'));

        if (File::isEmptyDirectory($path)) {
            File::deleteDirectory($path);
        }
    }

    /**
     * The day folders in (or under) a folder, oldest first. The folder may be
     * the main folder, one day, or the folder a zip was unpacked into.
     *
     * @return array<string, string> date => path
     */
    public function days(string $folder): array
    {
        $folder = rtrim($folder, '/\\');

        if (! File::isDirectory($folder)) {
            return [];
        }

        $days = [];
        $look = function (string $path, int $deeper) use (&$look, &$days): void {
            $name = basename($path);

            if (preg_match(self::DAY, $name) && File::exists($path.DIRECTORY_SEPARATOR.'manifest.json')) {
                $days[$name] ??= $path;

                return;
            }

            if ($deeper > 0) {
                foreach (File::directories($path) as $inside) {
                    $look($inside, $deeper - 1);
                }
            }
        };

        $look($folder, 3);
        ksort($days);

        return $days;
    }

    /**
     * @return array{manifest: array<string, mixed>, tables: array<string, list<array<string, mixed>>>, deleted: list<array<string, mixed>>}
     */
    public function readDay(string $path): array
    {
        $tables = [];

        foreach (BackupTables::names() as $table) {
            $rows = $this->read($path, $table.'.json');

            if ($rows !== []) {
                $tables[$table] = array_values($rows);
            }
        }

        return [
            'manifest' => $this->read($path, 'manifest.json'),
            'tables' => $tables,
            'deleted' => array_values($this->read($path, 'deleted.json')),
        ];
    }

    /** The dates of the day folders that are in the main folder now. */
    public function dates(string $folder): array
    {
        return array_keys($this->days($folder));
    }

    /** A note for whoever opens the main folder. */
    public function writeReadme(string $folder): void
    {
        File::ensureDirectoryExists($folder);
        File::put($folder.DIRECTORY_SEPARATOR.'READ-ME.txt', implode("\r\n", [
            config('app.name').' - day by day backup',
            '',
            'Every folder here is one day (for example 2027-01-02). Inside it are the',
            'rates, orders, purchase plan, trips, pickups, deliveries, payments, expenses',
            'and stock of that day.',
            '',
            'To put these days into the live system:',
            '  1. Open the live system and log in as the owner.',
            '  2. Open "Backup & import" in the menu (under More).',
            '  3. Press "Choose the backup folder" and choose THIS folder.',
            '  4. Press "Import". Days that are already there are not added twice.',
            '',
            'Do not change, rename or delete the files inside the day folders.',
            '',
        ]));
    }

    /** Pack a main folder into one zip file, with the main folder as its top. */
    public function zip(string $folder, string $zipPath, string $topName): void
    {
        if (! class_exists(ZipArchive::class)) {
            throw new BusinessRuleException(__('This server cannot make zip files. Ask for the PHP "zip" extension to be switched on.'));
        }

        $zip = new ZipArchive;

        if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new BusinessRuleException(__('The backup file could not be made.'));
        }

        $zip->addEmptyDir($topName);
        $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($folder, RecursiveDirectoryIterator::SKIP_DOTS));

        foreach ($files as $file) {
            if ($file->isFile()) {
                $inside = str_replace('\\', '/', substr($file->getPathname(), strlen(rtrim($folder, '/\\')) + 1));
                $zip->addFile($file->getPathname(), $topName.'/'.$inside);
            }
        }

        $zip->close();
    }

    public function dayPath(string $folder, string $date): string
    {
        return rtrim($folder, '/\\').DIRECTORY_SEPARATOR.$date;
    }

    /**
     * One row per line: small, and still easy to look into.
     *
     * @param  list<array<string, mixed>>  $rows
     */
    private function lines(array $rows): string
    {
        return "[\n".implode(",\n", array_map(fn (array $row): string => json_encode($row, self::JSON), $rows))."\n]\n";
    }

    /** Written beside and then moved into place, so a file is never half there. */
    private function put(string $path, string $name, string $contents): void
    {
        $target = $path.DIRECTORY_SEPARATOR.$name;

        File::put($target.'.tmp', $contents);
        File::move($target.'.tmp', $target);
    }

    /** @return array<int|string, mixed> */
    private function read(string $path, string $name): array
    {
        $file = $path.DIRECTORY_SEPARATOR.$name;

        if (! File::exists($file)) {
            return [];
        }

        try {
            $data = json_decode(File::get($file), true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            $data = null;
        }

        if (! is_array($data)) {
            throw new BusinessRuleException(__('The file :file of :day cannot be read. It is damaged.', ['file' => $name, 'day' => basename($path)]));
        }

        return $data;
    }
}
