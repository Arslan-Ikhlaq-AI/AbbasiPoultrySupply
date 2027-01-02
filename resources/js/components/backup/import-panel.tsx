import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    FolderOpen,
    Upload,
    XCircle,
} from 'lucide-react';
import { useRef, useState } from 'react';
import BackupController from '@/actions/App/Http/Controllers/BackupController';
import { Pill } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { formatDayMedium } from '@/lib/format';
import { t } from '@/lib/i18n';

export type BackupTable = { name: string; label: string };

type Manifest = {
    format?: number;
    date?: string;
    made_on?: string;
    made_at?: string;
    rows?: number;
    deleted?: number;
    counts?: Record<string, number>;
};

type Count = { added: number; updated: number; same: number; older: number };

type Totals = {
    added: number;
    changed: number;
    deleted: number;
    same: number;
    tables: Record<string, Count>;
    warnings: string[];
};

type Day = {
    date: string;
    files: Map<string, File>;
    manifest: Manifest | null;
    chosen: boolean;
    state: 'ready' | 'working' | 'done' | 'failed';
    error?: string;
    totals?: Totals;
};

type Part = { tables: Record<string, unknown[]>; deleted: unknown[] };

/** What goes to the server in one request (in characters of the files). */
const PART_SIZE = 900_000;

/** A day folder is called like 2027-01-02; its files are orders.json, payments.json ... */
const DAY_FILE = /(?:^|\/)(\d{4}-\d{2}-\d{2})\/([a-z_]+)\.json$/;

const xsrf = () =>
    decodeURIComponent(
        document.cookie
            .split('; ')
            .find((part) => part.startsWith('XSRF-TOKEN='))
            ?.slice('XSRF-TOKEN='.length) ?? '',
    );

async function readJson(file: File): Promise<unknown> {
    try {
        return JSON.parse(await file.text());
    } catch {
        throw new Error(
            t('The file :file cannot be read. It is damaged.', {
                file: file.name,
            }),
        );
    }
}

/**
 * Put a backup folder into this system. The folder is chosen in the browser
 * (the main folder with all its days, or one day). Its days are sent one by
 * one, oldest first; a day that is here already adds nothing.
 */
export function ImportPanel({ tables }: { tables: BackupTable[] }) {
    const input = useRef<HTMLInputElement>(null);
    const [days, setDays] = useState<Day[]>([]);
    const [reading, setReading] = useState(false);
    const [running, setRunning] = useState(false);
    const [finished, setFinished] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    const update = (date: string, change: Partial<Day>) =>
        setDays((all) =>
            all.map((day) => (day.date === date ? { ...day, ...change } : day)),
        );

    const choose = async (list: FileList | null) => {
        setProblem(null);
        setFinished(false);
        setReading(true);

        const found = new Map<string, Map<string, File>>();

        for (const file of Array.from(list ?? [])) {
            const path = (file.webkitRelativePath || file.name).replaceAll(
                '\\',
                '/',
            );
            const match = path.match(DAY_FILE);

            if (match) {
                if (!found.has(match[1])) {
                    found.set(match[1], new Map());
                }

                found.get(match[1])?.set(match[2], file);
            }
        }

        const next: Day[] = [];

        for (const date of [...found.keys()].sort()) {
            const files = found.get(date) ?? new Map<string, File>();
            const manifest = files.get('manifest');
            let read: Manifest | null = null;

            try {
                read = manifest
                    ? ((await readJson(manifest)) as Manifest)
                    : null;
            } catch {
                read = null;
            }

            next.push({
                date,
                files,
                manifest: read,
                chosen: read !== null,
                state: 'ready',
                error:
                    read === null
                        ? t(
                              'This day is not complete (it has no manifest.json). It is left out.',
                          )
                        : undefined,
            });
        }

        setDays(next);
        setReading(false);

        if (next.length === 0) {
            setProblem(
                t(
                    'No day folders found in this folder. Choose the main backup folder: it has folders called like 2027-01-02 inside.',
                ),
            );
        }

        if (input.current) {
            input.current.value = '';
        }
    };

    /** The files of one day, cut into requests the server takes, parents first. */
    const pack = async (day: Day): Promise<Part[]> => {
        const parts: Part[] = [];
        let current: Part = { tables: {}, deleted: [] };
        let size = 0;

        const flush = () => {
            if (Object.keys(current.tables).length > 0) {
                parts.push(current);
            }

            current = { tables: {}, deleted: [] };
            size = 0;
        };

        for (const { name } of tables) {
            const file = day.files.get(name);

            if (!file) {
                continue;
            }

            const rows = await readJson(file);

            if (!Array.isArray(rows)) {
                throw new Error(
                    t('The file :file cannot be read. It is damaged.', {
                        file: file.name,
                    }),
                );
            }

            if (file.size > PART_SIZE) {
                flush();
                const per = Math.max(
                    1,
                    Math.floor(rows.length / Math.ceil(file.size / PART_SIZE)),
                );

                for (let from = 0; from < rows.length; from += per) {
                    parts.push({
                        tables: { [name]: rows.slice(from, from + per) },
                        deleted: [],
                    });
                }

                continue;
            }

            if (size + file.size > PART_SIZE) {
                flush();
            }

            current.tables[name] = rows;
            size += file.size;
        }

        flush();

        if (parts.length === 0) {
            parts.push({ tables: {}, deleted: [] });
        }

        const deleted = day.files.get('deleted');

        if (deleted) {
            const rows = await readJson(deleted);
            parts[parts.length - 1].deleted = Array.isArray(rows) ? rows : [];
        }

        return parts;
    };

    const send = async (payload: Record<string, unknown>) => {
        let response: Response;

        try {
            response = await fetch(BackupController.import.url(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-XSRF-TOKEN': xsrf(),
                },
                body: JSON.stringify(payload),
            });
        } catch {
            throw new Error(t('No connection. Try again.'));
        }

        const body = await response.json().catch(() => null);

        if (!response.ok) {
            throw new Error(
                body?.message ??
                    (response.status === 419
                        ? t(
                              'Your login has expired. Reload the page and try again.',
                          )
                        : response.status === 413
                          ? t('This day is too big for the server to take.')
                          : t('Something went wrong.')),
            );
        }

        return body as {
            tables: Record<string, Count>;
            deleted: number;
            warnings: string[];
        };
    };

    const run = async () => {
        setRunning(true);
        setProblem(null);
        setFinished(false);

        let failed = false;

        for (const day of days.filter((d) => d.chosen && d.state !== 'done')) {
            update(day.date, { state: 'working', error: undefined });

            const totals: Totals = {
                added: 0,
                changed: 0,
                deleted: 0,
                same: 0,
                tables: {},
                warnings: [],
            };

            try {
                const parts = await pack(day);

                for (const [index, part] of parts.entries()) {
                    const result = await send({
                        date: day.date,
                        manifest: day.manifest,
                        tables: part.tables,
                        deleted: part.deleted,
                        last: index === parts.length - 1,
                        rows_before:
                            totals.added + totals.changed + totals.deleted,
                    });

                    for (const [name, count] of Object.entries(result.tables)) {
                        const sum = (totals.tables[name] ??= {
                            added: 0,
                            updated: 0,
                            same: 0,
                            older: 0,
                        });
                        sum.added += count.added;
                        sum.updated += count.updated;
                        sum.same += count.same;
                        sum.older += count.older;
                        totals.added += count.added;
                        totals.changed += count.updated;
                        totals.same += count.same + count.older;
                    }

                    totals.deleted += result.deleted;
                    totals.warnings.push(...result.warnings);
                }

                update(day.date, { state: 'done', totals });
            } catch (e) {
                update(day.date, {
                    state: 'failed',
                    error:
                        e instanceof Error
                            ? e.message
                            : t('Something went wrong.'),
                });
                failed = true;

                break;
            }
        }

        setRunning(false);
        setFinished(!failed);

        if (failed) {
            setProblem(
                t(
                    'The import stopped at the day marked in red. Nothing of that day was saved. The days before it are in. Fix the problem and press Import again.',
                ),
            );
        }

        router.reload({ only: ['logs', 'since'] });
    };

    const chosen = days.filter((d) => d.chosen && d.state !== 'done');

    return (
        <Panel>
            <PanelHeader
                title={t('Import a backup folder')}
                description={t(
                    'Choose the main backup folder (all its days), or one day folder. The days are put into this system oldest first. A day that is here already is not added twice.',
                )}
            />

            <div className="grid gap-4 p-5 sm:p-6">
                <input
                    ref={input}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => void choose(e.target.files)}
                    {...{ webkitdirectory: '', directory: '' }}
                />

                <div className="flex flex-wrap items-center gap-3">
                    <Button
                        type="button"
                        variant={days.length === 0 ? 'default' : 'outline'}
                        disabled={running || reading}
                        onClick={() => input.current?.click()}
                        className="h-12 rounded-xl px-5 text-base font-bold"
                    >
                        {reading ? <Spinner /> : <FolderOpen />}
                        {days.length === 0
                            ? t('Choose the backup folder')
                            : t('Choose another folder')}
                    </Button>

                    {days.length > 0 && (
                        <Button
                            type="button"
                            disabled={running || chosen.length === 0}
                            onClick={() => void run()}
                            className="h-12 rounded-xl px-6 text-base font-bold shadow-md shadow-primary/20"
                        >
                            {running ? <Spinner /> : <Upload />}
                            {chosen.length === 1
                                ? t('Import 1 day')
                                : t('Import :count days', {
                                      count: chosen.length,
                                  })}
                        </Button>
                    )}
                </div>

                <p className="text-xs font-medium text-muted-foreground">
                    {t(
                        'The browser asks "Upload these files to this site?". Press Upload: the files only go to this system.',
                    )}
                </p>

                {problem && (
                    <p
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-status-critical/40 bg-status-critical/[0.07] p-3.5 text-sm font-semibold text-status-critical-text"
                    >
                        <AlertTriangle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        {problem}
                    </p>
                )}

                {finished && (
                    <p
                        role="status"
                        className="flex items-start gap-2.5 rounded-xl border border-status-good/40 bg-status-good/[0.07] p-3.5 text-sm font-semibold text-status-good-text"
                    >
                        <CheckCircle2
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        {t(
                            'Import finished. Open the orders, trips and reports of those days to see them.',
                        )}
                    </p>
                )}

                {days.length > 0 && (
                    <ul className="grid gap-2">
                        {days.map((day) => (
                            <DayRow
                                key={day.date}
                                day={day}
                                tables={tables}
                                disabled={running}
                                onToggle={() =>
                                    update(day.date, { chosen: !day.chosen })
                                }
                            />
                        ))}
                    </ul>
                )}
            </div>
        </Panel>
    );
}

function DayRow({
    day,
    tables,
    disabled,
    onToggle,
}: {
    day: Day;
    tables: BackupTable[];
    disabled: boolean;
    onToggle: () => void;
}) {
    const { totals } = day;
    const changed = totals
        ? tables.filter(
              ({ name }) =>
                  (totals.tables[name]?.added ?? 0) +
                      (totals.tables[name]?.updated ?? 0) >
                  0,
          )
        : [];

    return (
        <li
            className={
                day.state === 'failed'
                    ? 'rounded-xl border border-status-critical/50 bg-status-critical/[0.05] p-3.5'
                    : 'rounded-xl border p-3.5'
            }
        >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <input
                    type="checkbox"
                    checked={day.chosen}
                    disabled={
                        disabled ||
                        day.manifest === null ||
                        day.state === 'done'
                    }
                    onChange={onToggle}
                    aria-label={t('Import :date', {
                        date: formatDayMedium(day.date),
                    })}
                    className="size-5 shrink-0 accent-primary"
                />
                <div className="min-w-0 flex-1 basis-44">
                    <p className="font-bold">{formatDayMedium(day.date)}</p>
                    <p className="text-xs font-medium text-muted-foreground tabular-nums">
                        {day.date}
                        {day.manifest &&
                            ` · ${t(':count rows', { count: day.manifest.rows ?? 0 })}`}
                        {(day.manifest?.deleted ?? 0) > 0 &&
                            ` · ${t(':count deleted', { count: day.manifest?.deleted ?? 0 })}`}
                        {day.manifest?.made_on &&
                            ` · ${day.manifest.made_on === 'local' ? t('from the local copy') : t('from the live system')}`}
                    </p>
                </div>

                {day.state === 'working' && (
                    <Pill tone="info">
                        <Spinner className="size-3.5" />
                        {t('Importing…')}
                    </Pill>
                )}
                {day.state === 'done' && (
                    <Pill tone="good" icon={CheckCircle2}>
                        {t('Imported')}
                    </Pill>
                )}
                {day.state === 'failed' && (
                    <Pill tone="critical" icon={XCircle}>
                        {t('Not imported')}
                    </Pill>
                )}
                {day.state === 'ready' && day.manifest !== null && (
                    <Pill tone="muted" icon={Clock}>
                        {day.chosen ? t('Ready') : t('Left out')}
                    </Pill>
                )}
            </div>

            {day.error && (
                <p className="mt-2 text-sm font-semibold text-status-critical-text">
                    {day.error}
                </p>
            )}

            {totals && (
                <div className="mt-2 grid gap-1.5 text-sm">
                    <p className="font-semibold">
                        {totals.added + totals.changed + totals.deleted === 0
                            ? t('Nothing new: this day was here already.')
                            : t(
                                  ':added added, :changed changed, :deleted deleted. :same were here already.',
                                  {
                                      added: totals.added,
                                      changed: totals.changed,
                                      deleted: totals.deleted,
                                      same: totals.same,
                                  },
                              )}
                    </p>
                    {changed.length > 0 && (
                        <p className="flex flex-wrap gap-1.5">
                            {changed.map(({ name, label }) => (
                                <span
                                    key={name}
                                    className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums"
                                >
                                    {label}{' '}
                                    {(totals.tables[name]?.added ?? 0) +
                                        (totals.tables[name]?.updated ?? 0)}
                                </span>
                            ))}
                        </p>
                    )}
                    {totals.warnings.map((warning, index) => (
                        <p
                            key={index}
                            className="flex items-start gap-2 text-xs font-medium text-status-warning-text"
                        >
                            <AlertTriangle
                                className="mt-0.5 size-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            {warning}
                        </p>
                    ))}
                </div>
            )}
        </li>
    );
}
