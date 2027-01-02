<?php

namespace App\Services\Backup;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Writes the day by day backup: for every day, everything that was added or
 * changed on that day (rates, plan, orders, trips, pickups, deliveries,
 * payments, expenses, stock ...) and everything that was deleted on it.
 *
 * A day folder can be imported by itself: the vendors, customers, drivers and
 * so on that its rows need are put in with it, also when they did not change.
 */
class BackupExporter
{
    /** @var array<string, array<int, array<string, mixed>|false>> rows looked up by number; false = not there */
    private array $cache = [];

    public function __construct(private readonly BackupFolder $folder) {}

    /**
     * @param  string|null  $from  first day (Y-m-d); null = everything there is
     * @param  string|null  $to  last day; null = today
     * @return array{folder: string, from: string|null, to: string, rows: int, days: list<array{date: string, rows: int, deleted: int, counts: array<string, int>}>}
     */
    public function export(string $folder, ?string $from = null, ?string $to = null, ?User $by = null, bool $log = true): array
    {
        $to ??= today()->toDateString();
        $this->cache = [];
        $this->register();

        $changed = $this->changed($from, $to);
        $deleted = $this->deleted($from, $to);
        $dates = array_values(array_unique([...array_keys($changed), ...array_keys($deleted)]));
        sort($dates);

        $this->folder->writeReadme($folder);

        // Days of an earlier backup that have nothing any more (their rows changed again later).
        foreach ($this->folder->dates($folder) as $old) {
            if (! in_array($old, $dates, true) && ($from === null || ($old >= $from && $old <= $to))) {
                $this->folder->removeDay($folder, $old);
            }
        }

        $schema = (string) DB::table('migrations')->max('migration');
        $days = [];

        foreach ($dates as $date) {
            $rows = $this->withWhatTheyNeed($changed[$date] ?? []);
            $tables = [];

            foreach (BackupTables::names() as $table) {
                if (! empty($rows[$table])) {
                    ksort($rows[$table]);
                    $tables[$table] = array_values(array_map(fn (array $row): array => $this->outgoing($table, $row), $rows[$table]));
                }
            }

            $counts = array_map('count', $tables);
            $gone = $deleted[$date] ?? [];

            $this->folder->writeDay($folder, $date, $tables, $gone, [
                'format' => BackupTables::FORMAT,
                'app' => config('app.name'),
                'date' => $date,
                'made_at' => now()->toDateTimeString(),
                'made_on' => config('backup.local') ? 'local' : 'live',
                'site' => parse_url((string) config('app.url'), PHP_URL_HOST) ?: null,
                'schema' => $schema,
                'rows' => array_sum($counts),
                'deleted' => count($gone),
                'counts' => $counts,
            ]);

            $days[] = ['date' => $date, 'rows' => array_sum($counts), 'deleted' => count($gone), 'counts' => $counts];
        }

        $total = array_sum(array_column($days, 'rows'));

        if ($log) {
            DB::table('backup_logs')->insert([
                'kind' => 'backup',
                'from_date' => $dates[0] ?? $from,
                'to_date' => $dates === [] ? $to : end($dates),
                'days' => count($days),
                'rows' => $total,
                'user_id' => $by?->id,
                'created_at' => now(),
            ]);
        }

        return ['folder' => $folder, 'from' => $from, 'to' => $to, 'rows' => $total, 'days' => $days];
    }

    /**
     * The first day the next routine backup has to write again: the day of the
     * last backup (work went on after it). Before the first backup: the day
     * this system was filled from another one, or everything (null).
     */
    public function since(): ?string
    {
        $last = DB::table('backup_logs')->where('kind', 'backup')->max('created_at')
            ?? DB::table('backup_logs')->where('kind', 'import')->min('created_at');

        return $last === null ? null : substr((string) $last, 0, 10);
    }

    /**
     * Keep the list of rows this system knows up to date: give a uuid to rows
     * that have none, note which known rows are gone (deleted) and add the new ones.
     */
    public function register(): void
    {
        $today = today()->toDateString();

        foreach (BackupTables::names() as $table) {
            DB::table($table)->whereNull('uuid')->select('id')->orderBy('id')->chunkById(500, function ($rows) use ($table): void {
                foreach ($rows as $row) {
                    DB::table($table)->where('id', $row->id)->update(['uuid' => (string) Str::uuid()]);
                }
            });

            $here = fn (Builder $query) => $query->selectRaw('1')->from($table)->whereColumn($table.'.uuid', 'backup_rows.uuid');

            DB::table('backup_rows')->where('table_name', $table)->whereNull('deleted_on')->whereNotExists($here)->update(['deleted_on' => $today]);
            DB::table('backup_rows')->where('table_name', $table)->whereNotNull('deleted_on')->whereExists($here)->update(['deleted_on' => null]);

            DB::table('backup_rows')->insertUsing(['table_name', 'uuid'], DB::table($table)
                ->selectRaw('?, uuid', [$table])
                ->whereNotNull('uuid')
                ->whereNotExists(fn (Builder $query) => $query->selectRaw('1')->from('backup_rows')
                    ->where('backup_rows.table_name', $table)
                    ->whereColumn('backup_rows.uuid', $table.'.uuid')));
        }
    }

    /**
     * Every row added or changed in the days asked for, by the day it last changed.
     *
     * @return array<string, array<string, array<int, array<string, mixed>>>> date => table => id => row
     */
    private function changed(?string $from, string $to): array
    {
        $days = [];
        $undated = [];

        foreach (BackupTables::names() as $table) {
            $stamp = Schema::hasColumn($table, 'updated_at') ? 'coalesce(updated_at, created_at)' : 'created_at';
            $query = DB::table($table)->orderBy('id');

            if ($from !== null) {
                $query->whereRaw("{$stamp} >= ?", [$from.' 00:00:00'])->whereRaw("{$stamp} <= ?", [$to.' 23:59:59']);
            }

            foreach ($query->cursor() as $row) {
                $row = (array) $row;
                $id = (int) $row['id'];
                $this->cache[$table][$id] = $row;
                $date = substr((string) ($row['updated_at'] ?? $row['created_at'] ?? ''), 0, 10);

                if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
                    $days[$date][$table][$id] = $row;
                } else {
                    $undated[$table][$id] = $row;
                }
            }
        }

        // Rows without a date (only when everything is asked for) go with the first day.
        if ($undated !== []) {
            $first = $days === [] ? $to : min(array_keys($days));

            foreach ($undated as $table => $rows) {
                $days[$first][$table] = ($days[$first][$table] ?? []) + $rows;
            }
        }

        return $days;
    }

    /**
     * Rows that were deleted, by the day that was noticed.
     *
     * @return array<string, list<array{table: string, uuid: string}>>
     */
    private function deleted(?string $from, string $to): array
    {
        $days = [];

        $rows = DB::table('backup_rows')->whereNotNull('deleted_on')
            ->when($from !== null, fn (Builder $query) => $query->where('deleted_on', '>=', $from)->where('deleted_on', '<=', $to))
            ->orderBy('table_name')->orderBy('uuid')
            ->get();

        foreach ($rows as $row) {
            $days[substr((string) $row->deleted_on, 0, 10)][] = ['table' => $row->table_name, 'uuid' => $row->uuid];
        }

        return $days;
    }

    /**
     * The rows of one day, and every row they point to (and those point to).
     *
     * @param  array<string, array<int, array<string, mixed>>>  $rows
     * @return array<string, array<int, array<string, mixed>>>
     */
    private function withWhatTheyNeed(array $rows): array
    {
        $looked = [];

        do {
            $missing = [];

            foreach ($rows as $table => $group) {
                foreach ($group as $id => $row) {
                    if (isset($looked[$table][$id])) {
                        continue;
                    }

                    $looked[$table][$id] = true;

                    foreach ($this->pointsTo($table, $row) as [$other, $otherId]) {
                        if (! isset($rows[$other][$otherId])) {
                            $missing[$other][$otherId] = true;
                        }
                    }
                }
            }

            foreach ($missing as $table => $ids) {
                $this->load($table, array_keys($ids));

                foreach (array_keys($ids) as $id) {
                    if (($this->cache[$table][$id] ?? false) !== false) {
                        $rows[$table][$id] = $this->cache[$table][$id];
                    }
                }
            }
        } while ($missing !== []);

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $row
     * @return list<array{0: string, 1: int}> table and row number of every row this one points to
     */
    private function pointsTo(string $table, array $row): array
    {
        $to = [];

        foreach (BackupTables::refs($table) as $column => $other) {
            if (($row[$column] ?? null) !== null) {
                $to[] = [$other, (int) $row[$column]];
            }
        }

        foreach (BackupTables::keyed($table) as $column => $other) {
            foreach (array_keys($this->decode($row[$column] ?? null)) as $key) {
                $to[] = [$other, (int) $key];
            }
        }

        if ($table === 'activity_logs' && ($row['subject_id'] ?? null) !== null && ($subject = BackupTables::tableOf($row['subject_type'] ?? null))) {
            $to[] = [$subject, (int) $row['subject_id']];
        }

        return $to;
    }

    /** @param  list<int>  $ids */
    private function load(string $table, array $ids): void
    {
        $ids = array_values(array_filter($ids, fn (int $id): bool => ! isset($this->cache[$table][$id])));

        foreach (array_chunk($ids, 500) as $chunk) {
            foreach (DB::table($table)->whereIn('id', $chunk)->get() as $row) {
                $this->cache[$table][(int) $row->id] = (array) $row;
            }

            foreach ($chunk as $id) {
                $this->cache[$table][$id] ??= false;
            }
        }
    }

    /**
     * A row as it is written to the file: it points to other rows by their uuid.
     *
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function outgoing(string $table, array $row): array
    {
        foreach (BackupTables::refs($table) as $column => $other) {
            if (($row[$column] ?? null) !== null) {
                $row[$column] = $this->uuidOf($other, (int) $row[$column]);
            }
        }

        foreach (BackupTables::keyed($table) as $column => $other) {
            if (($row[$column] ?? null) !== null) {
                $named = [];

                foreach ($this->decode($row[$column]) as $key => $value) {
                    if ($uuid = $this->uuidOf($other, (int) $key)) {
                        $named[$uuid] = $value;
                    }
                }

                $row[$column] = json_encode((object) $named);
            }
        }

        if ($table === 'activity_logs' && ($row['subject_id'] ?? null) !== null) {
            $subject = BackupTables::tableOf($row['subject_type'] ?? null);
            $row['subject_id'] = $subject === null ? null : $this->uuidOf($subject, (int) $row['subject_id']);
        }

        foreach (BackupTables::skipped($table) as $column) {
            unset($row[$column]);
        }

        return $row;
    }

    private function uuidOf(string $table, int $id): ?string
    {
        $row = $this->cache[$table][$id] ?? false;

        return $row === false ? null : ($row['uuid'] ?? null);
    }

    /** @return array<int|string, mixed> */
    private function decode(mixed $json): array
    {
        $data = is_string($json) ? json_decode($json, true) : null;

        return is_array($data) ? $data : [];
    }
}
