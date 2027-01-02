<?php

namespace App\Http\Controllers;

use App\Exceptions\BusinessRuleException;
use App\Services\Backup\BackupExporter;
use App\Services\Backup\BackupFolder;
use App\Services\Backup\BackupImporter;
use App\Services\Backup\BackupTables;
use App\Support\Activity;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Backup & import (owner only). The same page on the live site and on the
 * local copy:
 *
 *   backup  the work of each day goes into its own folder (saved in the backup
 *           folder on the local copy, or downloaded as one zip file)
 *   import  a backup folder is chosen in the browser and its days are put into
 *           this system, oldest first
 */
class BackupController extends Controller
{
    public function index(BackupExporter $exporter, BackupFolder $folder): Response
    {
        $local = (bool) config('backup.local');
        $path = (string) config('backup.folder');

        return Inertia::render('backup/index', [
            'local' => $local,
            'folder' => $path,
            'everyMinutes' => (int) config('backup.every_minutes'),
            'today' => today()->toDateString(),
            // The first day the next backup writes again (null = everything, it is the first one).
            'since' => $exporter->since(),
            'daysInFolder' => $local ? rescue(fn () => $folder->dates($path), [], false) : [],
            'canZip' => class_exists(\ZipArchive::class),
            // In the order the files of a day are imported.
            'tables' => array_map(fn (string $table): array => ['name' => $table, 'label' => __(BackupTables::label($table))], BackupTables::names()),
            'logs' => DB::table('backup_logs')
                ->leftJoin('users', 'users.id', '=', 'backup_logs.user_id')
                ->orderByDesc('backup_logs.id')
                ->limit(30)
                ->get(['backup_logs.id', 'backup_logs.kind', 'backup_logs.from_date', 'backup_logs.to_date', 'backup_logs.days', 'backup_logs.rows', 'backup_logs.note', 'backup_logs.created_at', 'users.name as user'])
                ->map(fn (object $log): array => [
                    'id' => (int) $log->id,
                    'kind' => $log->kind,
                    'from' => $log->from_date === null ? null : substr((string) $log->from_date, 0, 10),
                    'to' => $log->to_date === null ? null : substr((string) $log->to_date, 0, 10),
                    'days' => (int) $log->days,
                    'rows' => (int) $log->rows,
                    'note' => $log->note,
                    'at' => (string) $log->created_at,
                    'user' => $log->user,
                ]),
        ]);
    }

    /** Save the days into the backup folder of this computer, now. */
    public function store(Request $request, BackupExporter $exporter): RedirectResponse
    {
        [$from, $to] = $this->days($request, $exporter);

        $result = $exporter->export((string) config('backup.folder'), $from, $to, $request->user());

        Activity::log('backup.saved', 'Saved the day by day backup: '.count($result['days']).' day(s), '.$result['rows'].' rows');

        $this->toast(count($result['days']) === 0
            ? __('Nothing new to save: the backup folder is up to date.')
            : __('Backup saved: :days day(s) in :folder', ['days' => count($result['days']), 'folder' => $result['folder']]));

        return to_route('backup.index');
    }

    /** The same days as one zip file, to carry to another computer. */
    public function download(Request $request, BackupExporter $exporter, BackupFolder $folder): BinaryFileResponse|RedirectResponse
    {
        [$from, $to] = $this->days($request, $exporter);

        $work = storage_path('app/backup-tmp/'.Str::random(16));
        $main = $work.DIRECTORY_SEPARATOR.'AbbasiBackup';

        try {
            $result = $exporter->export($main, $from, $to, $request->user());

            if ($result['days'] === []) {
                $this->toast(__('Nothing was added or changed in these days.'), 'warning');

                return to_route('backup.index');
            }

            $dates = array_column($result['days'], 'date');
            $zip = storage_path('app/backup-tmp/AbbasiBackup-'.$dates[0].'-to-'.end($dates).'-'.Str::random(6).'.zip');
            $folder->zip($main, $zip, 'AbbasiBackup');
        } finally {
            File::deleteDirectory($work);
        }

        Activity::log('backup.downloaded', 'Downloaded the day by day backup: '.count($result['days']).' day(s), '.$result['rows'].' rows');

        return response()->download($zip, 'AbbasiBackup-'.$dates[0].'-to-'.end($dates).'.zip')->deleteFileAfterSend();
    }

    /**
     * One day of a backup folder (or a part of a big day), read by the browser
     * and sent here as JSON. Days come oldest first; a day that fails is not saved.
     */
    public function import(Request $request, BackupImporter $importer): JsonResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'manifest' => ['required', 'array'],
            'tables' => ['present', 'array'],
            'deleted' => ['nullable', 'array'],
            // The last part of the day, and what the parts before it changed.
            'last' => ['nullable', 'boolean'],
            'rows_before' => ['nullable', 'integer', 'min:0'],
        ]);

        @set_time_limit(600);

        $importer->check($data['manifest']);

        foreach (array_keys($data['tables']) as $table) {
            if (! BackupTables::has((string) $table)) {
                throw new BusinessRuleException(__('The file :file does not belong in a backup of this system.', ['file' => $table.'.json']));
            }
        }

        $result = $importer->import($data['tables'], $data['deleted'] ?? []);

        if ($request->boolean('last', true)) {
            $changed = $importer->changed($result) + (int) ($data['rows_before'] ?? 0);
            $importer->log($data['date'], $changed, $data['manifest']['made_on'] ?? null, $request->user());

            if ($changed > 0) {
                Activity::log('backup.imported', 'Imported the backup of '.$data['date'].': '.$changed.' rows added, changed or deleted');
            }
        }

        return response()->json(['date' => $data['date'], ...$result]);
    }

    /**
     * Which days to write: new work since the last backup, chosen days, or everything.
     *
     * @return array{0: string|null, 1: string|null}
     */
    private function days(Request $request, BackupExporter $exporter): array
    {
        $data = $request->validate([
            'range' => ['nullable', Rule::in(['new', 'days', 'all'])],
            'from' => ['required_if:range,days', 'nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        return match ($data['range'] ?? 'new') {
            'all' => [null, null],
            'days' => [$data['from'], $data['to'] ?? null],
            default => [$exporter->since(), null],
        };
    }
}
