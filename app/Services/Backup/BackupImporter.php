<?php

namespace App\Services\Backup;

use App\Exceptions\BusinessRuleException;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Puts the rows of a day backup into this system.
 *
 * A row is found by its uuid. When it is here already it is changed only when
 * the backup has a newer version of it; otherwise it is added. So importing
 * the same day twice adds nothing twice, and the order of the days does not
 * matter for the result. Rows point to each other by uuid in the files and by
 * number here, so the numbers are worked out again on the way in. A new row
 * keeps the number it had when that number is still free.
 *
 * Nothing is sent to drivers, WhatsApp or other systems because of an import.
 */
class BackupImporter
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    /** @var array<string, array<string, int>> table => uuid => the row number here */
    private array $ids = [];

    /** @var array<string, array<string, array{type: string, nullable: bool}>> */
    private array $columns = [];

    /** @var list<string> */
    private array $warnings = [];

    /**
     * @param  array<string, mixed>  $manifest  the manifest.json of the day
     *
     * @throws BusinessRuleException when the backup cannot be used here
     */
    public function check(array $manifest): void
    {
        if (($manifest['format'] ?? null) !== BackupTables::FORMAT) {
            throw new BusinessRuleException(__('This is not a backup of this system, or it was made by a newer version. Update this system first.'));
        }

        $schema = (string) ($manifest['schema'] ?? '');

        if ($schema !== '' && ! DB::table('migrations')->where('migration', $schema)->exists()) {
            throw new BusinessRuleException(__('This backup was made by a newer version of the system. Update this system first, then import again.'));
        }
    }

    /**
     * @param  array<string, mixed>  $tables  table => rows, as read from the files of one day
     * @param  array<int, mixed>  $deleted  rows deleted on that day: table and uuid
     * @return array{tables: array<string, array{added: int, updated: int, same: int, older: int}>, deleted: int, warnings: list<string>}
     *
     * @throws BusinessRuleException nothing of this call is saved
     */
    public function import(array $tables, array $deleted = []): array
    {
        $this->ids = [];
        $this->warnings = [];

        return DB::transaction(function () use ($tables, $deleted): array {
            $result = [];

            foreach (BackupTables::names() as $table) {
                $rows = $tables[$table] ?? [];

                if (is_array($rows) && $rows !== []) {
                    $result[$table] = $this->table($table, array_values($rows));
                }
            }

            return ['tables' => $result, 'deleted' => $this->delete($deleted), 'warnings' => $this->warnings];
        });
    }

    /**
     * How many rows an import added, changed or deleted.
     *
     * @param  array{tables: array<string, array<string, int>>, deleted: int}  $result
     */
    public function changed(array $result): int
    {
        return (int) collect($result['tables'])->sum(fn (array $count): int => $count['added'] + $count['updated']) + $result['deleted'];
    }

    /** Remember that a day was imported, for the list on the Backup & import page. */
    public function log(string $date, int $rows, ?string $madeOn = null, ?User $by = null): void
    {
        DB::table('backup_logs')->insert([
            'kind' => 'import',
            'from_date' => $date,
            'to_date' => $date,
            'days' => 1,
            'rows' => $rows,
            'note' => $madeOn,
            'user_id' => $by?->id,
            'created_at' => now(),
        ]);
    }

    /**
     * @param  list<mixed>  $rows
     * @return array{added: int, updated: int, same: int, older: int}
     */
    private function table(string $table, array $rows): array
    {
        $count = ['added' => 0, 'updated' => 0, 'same' => 0, 'older' => 0];
        $columns = array_diff_key($this->columns($table), ['id' => true], array_flip(BackupTables::skipped($table)));
        $refs = BackupTables::refs($table);

        foreach ($rows as $row) {
            if (! is_array($row) || ! is_string($row['uuid'] ?? null) || ! preg_match(self::UUID, $row['uuid'])) {
                throw new BusinessRuleException(__('The file :file is damaged: a row has no name.', ['file' => $table.'.json']));
            }
        }

        // As they were made: a row that points to an older row of its own table finds it there.
        usort($rows, fn (array $a, array $b): int => (int) ($a['id'] ?? 0) <=> (int) ($b['id'] ?? 0));

        $this->findNumbers($table, $rows);
        $here = $this->rowsHere($table, array_column($rows, 'uuid'));
        $taken = $this->numbersTaken($table, $rows);
        $later = [];

        foreach ($rows as $row) {
            $uuid = strtolower($row['uuid']);
            $values = ['uuid' => $uuid];

            foreach (array_keys($columns) as $column) {
                if ($column !== 'uuid' && array_key_exists($column, $row)) {
                    $values[$column] = $this->plain($row[$column], $table, $column);
                }
            }

            foreach ($refs as $column => $other) {
                if (($values[$column] ?? null) === null) {
                    continue;
                }

                $id = $this->ids[$other][strtolower((string) $values[$column])] ?? null;

                if ($id === null && $other === $table) {
                    // It is further down in this same file.
                    $later[] = [$uuid, $column, strtolower((string) $values[$column])];
                } elseif ($id === null && ! $columns[$column]['nullable']) {
                    throw new BusinessRuleException(__(':kind: a row needs a row of ":other" that is not in this backup and not in this system.', [
                        'kind' => __(BackupTables::label($table)),
                        'other' => __(BackupTables::label($other)),
                    ]));
                } elseif ($id === null) {
                    $this->warnings[] = __(':kind: row :number points to a row of ":other" that is not in this backup. That link was left empty.', [
                        'kind' => __(BackupTables::label($table)),
                        'number' => $row['id'] ?? '?',
                        'other' => __(BackupTables::label($other)),
                    ]);
                }

                $values[$column] = $id;
            }

            $values = $this->renumber($table, $values);

            $target = $here[$uuid] ?? $this->sameByNature($table, $values);

            try {
                if ($target === null) {
                    $wanted = (int) ($row['id'] ?? 0);

                    // The same number as where it was made, when nothing here has it.
                    if ($wanted > 0 && ! isset($taken[$wanted])) {
                        DB::table($table)->insert(['id' => $wanted, ...$values]);
                        $id = $wanted;
                    } else {
                        $id = (int) DB::table($table)->insertGetId($values);
                    }

                    $taken[$id] = true;
                    $count['added']++;
                } else {
                    $id = (int) $target['id'];

                    if ($this->same($table, $target, $values)) {
                        $count['same']++;
                    } elseif ($this->stamp($values) < $this->stamp($target)) {
                        // What is here is newer: it stays. Only the name is made the same.
                        DB::table($table)->where('id', $id)->update(['uuid' => $uuid]);
                        $count['older']++;
                    } else {
                        DB::table($table)->where('id', $id)->update($values);
                        $count['updated']++;
                    }
                }
            } catch (QueryException $e) {
                throw new BusinessRuleException(__(':kind: row :number could not be saved (:reason).', [
                    'kind' => __(BackupTables::label($table)),
                    'number' => $row['id'] ?? '?',
                    'reason' => $this->reason($e),
                ]), previous: $e);
            }

            $this->ids[$table][$uuid] = $id;
        }

        foreach ($later as [$uuid, $column, $parent]) {
            if (isset($this->ids[$table][$parent])) {
                DB::table($table)->where('id', $this->ids[$table][$uuid])->update([$column => $this->ids[$table][$parent]]);
            }
        }

        $this->remember($table, array_map('strtolower', array_column($rows, 'uuid')));

        return $count;
    }

    /**
     * Row numbers in places that are not a plain column: the drivers of a day
     * that was closed, and what a line of the activity log is about.
     *
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function renumber(string $table, array $values): array
    {
        foreach (BackupTables::keyed($table) as $column => $other) {
            $named = is_string($values[$column] ?? null) ? json_decode($values[$column], true) : null;

            if (is_array($named)) {
                $numbered = [];

                foreach ($named as $uuid => $value) {
                    if (($id = $this->ids[$other][strtolower((string) $uuid)] ?? null) !== null) {
                        $numbered[$id] = $value;
                    }
                }

                $values[$column] = json_encode((object) $numbered);
            }
        }

        if ($table === 'activity_logs' && array_key_exists('subject_id', $values)) {
            $subject = BackupTables::tableOf($values['subject_type'] ?? null);
            $values['subject_id'] = $subject === null || $values['subject_id'] === null
                ? null
                : ($this->ids[$subject][strtolower((string) $values['subject_id'])] ?? null);
        }

        return $values;
    }

    /**
     * Look up, in one go, the number here of every row the incoming rows point to.
     *
     * @param  list<array<string, mixed>>  $rows
     */
    private function findNumbers(string $table, array $rows): void
    {
        $wanted = [];

        foreach ($rows as $row) {
            foreach (BackupTables::refs($table) as $column => $other) {
                if (is_string($row[$column] ?? null)) {
                    $wanted[$other][strtolower($row[$column])] = true;
                }
            }

            foreach (BackupTables::keyed($table) as $column => $other) {
                $named = is_string($row[$column] ?? null) ? json_decode($row[$column], true) : null;

                foreach (array_keys(is_array($named) ? $named : []) as $uuid) {
                    $wanted[$other][strtolower((string) $uuid)] = true;
                }
            }

            if ($table === 'activity_logs' && is_string($row['subject_id'] ?? null) && ($subject = BackupTables::tableOf($row['subject_type'] ?? null))) {
                $wanted[$subject][strtolower($row['subject_id'])] = true;
            }
        }

        foreach ($wanted as $other => $uuids) {
            $unknown = array_keys(array_diff_key($uuids, $this->ids[$other] ?? []));

            foreach (array_chunk($unknown, 500) as $chunk) {
                foreach (DB::table($other)->whereIn('uuid', $chunk)->pluck('id', 'uuid') as $uuid => $id) {
                    $this->ids[$other][strtolower((string) $uuid)] = (int) $id;
                }
            }
        }
    }

    /**
     * The incoming rows that are here already, by uuid.
     *
     * @param  list<string>  $uuids
     * @return array<string, array<string, mixed>>
     */
    private function rowsHere(string $table, array $uuids): array
    {
        $here = [];

        foreach (array_chunk($uuids, 500) as $chunk) {
            foreach (DB::table($table)->whereIn('uuid', $chunk)->get() as $row) {
                $here[strtolower((string) $row->uuid)] = (array) $row;
            }
        }

        return $here;
    }

    /**
     * Which of the numbers the incoming rows had are used here by another row.
     *
     * @param  list<array<string, mixed>>  $rows
     * @return array<int, true>
     */
    private function numbersTaken(string $table, array $rows): array
    {
        $taken = [];

        foreach (array_chunk(array_filter(array_map(fn (array $row): int => (int) ($row['id'] ?? 0), $rows)), 500) as $chunk) {
            foreach (DB::table($table)->whereIn('id', $chunk)->pluck('id') as $id) {
                $taken[(int) $id] = true;
            }
        }

        return $taken;
    }

    /**
     * A row that is the same thing without having the same uuid: it was made on
     * both sides (the plan of one day, a customer with the same number).
     *
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>|null
     */
    private function sameByNature(string $table, array $values): ?array
    {
        $natural = BackupTables::natural($table);

        if ($natural === []) {
            return null;
        }

        $query = DB::table($table);

        foreach ($natural as $column) {
            if (($values[$column] ?? null) === null) {
                return null;
            }

            $query->where($column, $values[$column]);
        }

        $row = $query->first();

        return $row === null ? null : (array) $row;
    }

    /**
     * Nothing to change: every value of the backup is what is here already.
     *
     * @param  array<string, mixed>  $target
     * @param  array<string, mixed>  $values
     */
    private function same(string $table, array $target, array $values): bool
    {
        $columns = $this->columns($table);

        foreach ($values as $column => $value) {
            $has = $target[$column] ?? null;

            if ($value === null || $has === null) {
                if ($value !== $has) {
                    return false;
                }

                continue;
            }

            $type = $columns[$column]['type'];

            $equal = match (true) {
                $this->isNumber($type) => is_numeric($value) && is_numeric($has) && abs((float) $value - (float) $has) < 0.000001,
                $type === 'date' => substr((string) $value, 0, 10) === substr((string) $has, 0, 10),
                $column === 'uuid' => strtolower((string) $value) === strtolower((string) $has),
                default => (string) $value === (string) $has,
            };

            if (! $equal) {
                return false;
            }
        }

        return true;
    }

    /** @param  array<string, mixed>  $row */
    private function stamp(array $row): string
    {
        return substr((string) ($row['updated_at'] ?? $row['created_at'] ?? ''), 0, 19);
    }

    /**
     * @param  array<int, mixed>  $deleted
     */
    private function delete(array $deleted): int
    {
        $uuids = [];

        foreach ($deleted as $row) {
            if (is_array($row) && BackupTables::has((string) ($row['table'] ?? '')) && preg_match(self::UUID, (string) ($row['uuid'] ?? ''))) {
                $uuids[$row['table']][] = strtolower($row['uuid']);
            }
        }

        $count = 0;

        // Children first, so nothing is deleted from under another row.
        foreach (array_reverse(BackupTables::names()) as $table) {
            foreach (array_chunk($uuids[$table] ?? [], 500) as $chunk) {
                foreach (DB::table($table)->whereIn('uuid', $chunk)->pluck('id', 'uuid') as $uuid => $id) {
                    try {
                        DB::transaction(fn () => DB::table($table)->where('id', $id)->delete());
                        DB::table('backup_rows')->where('table_name', $table)->where('uuid', $uuid)->delete();
                        $count++;
                    } catch (QueryException) {
                        $this->warnings[] = __(':kind: row :number was deleted in the backup, but it is still used here. It was kept.', [
                            'kind' => __(BackupTables::label($table)),
                            'number' => $id,
                        ]);
                    }
                }
            }
        }

        return $count;
    }

    /**
     * The rows that came in are known to this system now (see BackupExporter::register).
     *
     * @param  list<string>  $uuids
     */
    private function remember(string $table, array $uuids): void
    {
        foreach (array_chunk($uuids, 500) as $chunk) {
            DB::table('backup_rows')->where('table_name', $table)->whereIn('uuid', $chunk)->whereNotNull('deleted_on')->update(['deleted_on' => null]);
            DB::table('backup_rows')->insertOrIgnore(array_map(fn (string $uuid): array => ['table_name' => $table, 'uuid' => $uuid], $chunk));
        }
    }

    /** Only plain values go into a column: text, a number or nothing. */
    private function plain(mixed $value, string $table, string $column): string|int|float|null
    {
        if (is_bool($value)) {
            return (int) $value;
        }

        if ($value === null || is_string($value) || is_int($value) || is_float($value)) {
            return $value;
        }

        throw new BusinessRuleException(__('The file :file is damaged: ":column" is not a plain value.', ['file' => $table.'.json', 'column' => $column]));
    }

    /** @return array<string, array{type: string, nullable: bool}> */
    private function columns(string $table): array
    {
        return $this->columns[$table] ??= collect(Schema::getColumns($table))
            ->mapWithKeys(fn (array $column): array => [$column['name'] => [
                'type' => strtolower((string) $column['type_name']),
                'nullable' => (bool) $column['nullable'],
            ]])
            ->all();
    }

    private function isNumber(string $type): bool
    {
        return in_array($type, ['integer', 'int', 'bigint', 'smallint', 'tinyint', 'mediumint', 'decimal', 'numeric', 'float', 'double', 'real'], true);
    }

    /** The database's own words, short enough to show. */
    private function reason(QueryException $e): string
    {
        $message = $e->getPrevious()?->getMessage() ?? $e->getMessage();

        return mb_strimwidth((string) preg_replace('/\s+/', ' ', $message), 0, 200, '...');
    }
}
