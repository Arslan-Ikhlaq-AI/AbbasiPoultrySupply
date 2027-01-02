import { router } from '@inertiajs/react';
import {
    CalendarDays,
    Download,
    FolderCheck,
    HardDriveDownload,
    Save,
    Upload,
} from 'lucide-react';
import { useState } from 'react';
import BackupController from '@/actions/App/Http/Controllers/BackupController';
import { Field, Page, Pill } from '@/components/app';
import { ImportPanel } from '@/components/backup/import-panel';
import type { BackupTable } from '@/components/backup/import-panel';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { formatDayMedium, formatDayShort, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as backupIndex } from '@/routes/backup';

type Log = {
    id: number;
    kind: 'backup' | 'import';
    from: string | null;
    to: string | null;
    days: number;
    rows: number;
    note: string | null;
    at: string;
    user: string | null;
};

type Range = 'new' | 'days' | 'all';

type Props = {
    /** true on the office computer that works without internet. */
    local: boolean;
    /** The main backup folder on this computer. */
    folder: string;
    everyMinutes: number;
    today: string;
    /** The first day the next backup writes again; null before the first backup. */
    since: string | null;
    daysInFolder: string[];
    canZip: boolean;
    tables: BackupTable[];
    logs: Log[];
};

export default function Backup({
    local,
    folder,
    everyMinutes,
    today,
    since,
    daysInFolder,
    canZip,
    tables,
    logs,
}: Props) {
    const [range, setRange] = useState<Range>('new');
    const [from, setFrom] = useState(today);
    const [to, setTo] = useState(today);
    const [saving, setSaving] = useState(false);

    const choice =
        range === 'days' ? { range, from, to } : ({ range } as const);
    const lastBackup = logs.find((log) => log.kind === 'backup') ?? null;

    const ranges: { value: Range; title: string; text: string }[] = [
        {
            value: 'new',
            title: t('New work'),
            text:
                since === null
                    ? t('Everything: this is the first backup.')
                    : t('Everything since :date, today included.', {
                          date: formatDayMedium(since),
                      }),
        },
        {
            value: 'days',
            title: t('Chosen days'),
            text: t('Only the days you choose.'),
        },
        {
            value: 'all',
            title: t('Everything'),
            text: t(
                'Every day there is. For a new computer that starts from the live data.',
            ),
        },
    ];

    return (
        <Page
            eyebrow={t('Setup')}
            title={t('Backup & import')}
            description={
                local
                    ? t(
                          'This is the local copy on this computer. It works without internet. The work of each day is saved into its own folder. When there is internet again, import those folders in the live system.',
                      )
                    : t(
                          'This is the live system. Import here the day folders the local computer has saved. To start a local computer, download a backup of the live data first.',
                      )
            }
            actions={
                <Pill
                    tone={local ? 'warning' : 'good'}
                    className="h-9 px-3.5 text-sm"
                >
                    {local ? t('Local copy') : t('Live system')}
                </Pill>
            }
        >
            <div className="grid items-start gap-5 xl:grid-cols-2">
                {/* 1. Save the days */}
                <Panel>
                    <PanelHeader
                        title={t('Save a backup')}
                        description={t(
                            'One folder per day. Inside it: the rates, purchase plan, orders, trips, pickups, deliveries, payments, expenses and stock of that day.',
                        )}
                    />

                    <div className="grid gap-4 p-5 sm:p-6">
                        {local && (
                            <div className="grid gap-1.5 rounded-xl border bg-muted/50 p-3.5">
                                <p className="flex items-start gap-2 text-sm font-semibold">
                                    <FolderCheck
                                        className="mt-0.5 size-4 shrink-0 text-status-good-text"
                                        aria-hidden="true"
                                    />
                                    {t(
                                        'Saved by itself every :minutes minutes while the system is running, into:',
                                        { minutes: everyMinutes },
                                    )}
                                </p>
                                <p className="ps-6 text-sm font-bold break-all">
                                    <bdi dir="ltr">{folder}</bdi>
                                </p>
                                <p className="ps-6 text-xs font-medium text-muted-foreground">
                                    {lastBackup
                                        ? t('Last backup: :day at :time.', {
                                              day: formatDayMedium(
                                                  lastBackup.at.slice(0, 10),
                                              ),
                                              time: formatTime(
                                                  lastBackup.at.replace(
                                                      ' ',
                                                      'T',
                                                  ),
                                              ),
                                          })
                                        : t('No backup made yet.')}{' '}
                                    {daysInFolder.length > 0 &&
                                        t(
                                            ':count days in the folder, from :first to :last.',
                                            {
                                                count: daysInFolder.length,
                                                first: formatDayShort(
                                                    daysInFolder[0],
                                                ),
                                                last: formatDayShort(
                                                    daysInFolder[
                                                        daysInFolder.length - 1
                                                    ],
                                                ),
                                            },
                                        )}
                                </p>
                            </div>
                        )}

                        <div
                            role="radiogroup"
                            aria-label={t('Which days')}
                            className="grid gap-2 sm:grid-cols-3"
                        >
                            {ranges.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={range === option.value}
                                    onClick={() => setRange(option.value)}
                                    className={cn(
                                        'rounded-xl border-2 p-3 text-start transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                                        range === option.value
                                            ? 'border-primary bg-primary/[0.06]'
                                            : 'border-border hover:bg-muted/60',
                                    )}
                                >
                                    <span className="block text-sm font-bold">
                                        {option.title}
                                    </span>
                                    <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
                                        {option.text}
                                    </span>
                                </button>
                            ))}
                        </div>

                        {range === 'days' && (
                            <div className="grid gap-3 sm:grid-cols-2">
                                <Field label={t('From')} htmlFor="backup-from">
                                    <Input
                                        id="backup-from"
                                        type="date"
                                        value={from}
                                        max={to}
                                        onChange={(e) =>
                                            setFrom(e.target.value)
                                        }
                                        className="h-12"
                                    />
                                </Field>
                                <Field label={t('To')} htmlFor="backup-to">
                                    <Input
                                        id="backup-to"
                                        type="date"
                                        value={to}
                                        min={from}
                                        onChange={(e) => setTo(e.target.value)}
                                        className="h-12"
                                    />
                                </Field>
                            </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                            {local && (
                                <Button
                                    type="button"
                                    disabled={saving}
                                    onClick={() =>
                                        router.post(
                                            BackupController.store.url(),
                                            choice,
                                            {
                                                preserveScroll: true,
                                                onStart: () => setSaving(true),
                                                onFinish: () =>
                                                    setSaving(false),
                                            },
                                        )
                                    }
                                    className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                                >
                                    {saving ? <Spinner /> : <Save />}
                                    {t('Save in the backup folder now')}
                                </Button>
                            )}
                            {canZip && (
                                <Button
                                    asChild
                                    variant={local ? 'outline' : 'default'}
                                    className="h-12 rounded-xl px-5 text-base font-bold"
                                >
                                    {/* A plain link: the browser downloads the file. */}
                                    <a
                                        href={BackupController.download.url({
                                            query: choice,
                                        })}
                                    >
                                        <Download />
                                        {t('Download as one zip file')}
                                    </a>
                                </Button>
                            )}
                        </div>

                        <p className="text-xs font-medium text-muted-foreground">
                            {local
                                ? t(
                                      'The zip file is the same backup in one file, to carry on a USB stick. Unpack it before importing.',
                                  )
                                : t(
                                      'Unpack the zip file on the local computer (right click, "Extract All"). Then import the folder there.',
                                  )}
                        </p>
                    </div>
                </Panel>

                {/* 2. Put days into this system */}
                <ImportPanel tables={tables} />
            </div>

            {/* What was saved and imported */}
            <Panel>
                <PanelHeader
                    title={t('Backups and imports so far')}
                    description={t('The last 30, newest first.')}
                />
                <div className="p-5 sm:p-6">
                    {logs.length === 0 ? (
                        <p className="rounded-xl border border-dashed p-6 text-center text-sm font-medium text-muted-foreground">
                            {t('Nothing yet.')}
                        </p>
                    ) : (
                        <ul className="grid gap-2">
                            {logs.map((log) => (
                                <li
                                    key={log.id}
                                    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border p-3"
                                >
                                    <Pill
                                        tone={
                                            log.kind === 'import'
                                                ? 'info'
                                                : 'muted'
                                        }
                                        icon={
                                            log.kind === 'import'
                                                ? Upload
                                                : HardDriveDownload
                                        }
                                    >
                                        {log.kind === 'import'
                                            ? t('Imported')
                                            : t('Backup')}
                                    </Pill>
                                    <span className="flex min-w-0 flex-1 basis-48 items-center gap-1.5 text-sm font-semibold">
                                        <CalendarDays
                                            className="size-4 shrink-0 text-muted-foreground"
                                            aria-hidden="true"
                                        />
                                        {log.from === null
                                            ? t('No days')
                                            : log.from === log.to ||
                                                log.to === null
                                              ? formatDayMedium(log.from)
                                              : t(':from to :to', {
                                                    from: formatDayMedium(
                                                        log.from,
                                                    ),
                                                    to: formatDayMedium(log.to),
                                                })}
                                    </span>
                                    <span className="text-sm font-medium text-muted-foreground tabular-nums">
                                        {log.kind === 'import'
                                            ? t(':count rows changed', {
                                                  count: log.rows,
                                              })
                                            : t(':days days, :count rows', {
                                                  days: log.days,
                                                  count: log.rows,
                                              })}
                                    </span>
                                    <span className="text-xs font-medium text-muted-foreground">
                                        {formatDayShort(log.at.slice(0, 10))}{' '}
                                        {formatTime(log.at.replace(' ', 'T'))}
                                        {' · '}
                                        {log.user ?? t('By itself')}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </Panel>
        </Page>
    );
}

Backup.layout = {
    breadcrumbs: [{ title: t('Backup & import'), href: backupIndex() }],
};
