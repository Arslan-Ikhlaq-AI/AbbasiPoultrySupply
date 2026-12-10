import type { LucideIcon } from 'lucide-react';
import {
    ClipboardCheck,
    ClipboardList,
    History,
    PackageCheck,
    PackagePlus,
    Search,
    Store,
    Truck,
    UserCog,
    UserRound,
    Wallet,
    Warehouse,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { EmptyState, Page } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { Input } from '@/components/ui/input';
import { formatDayLong, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as activityIndex } from '@/routes/activity';

type Log = {
    id: number;
    /** e.g. "order.delivered", "payment.collected". */
    action: string;
    description: string;
    /** Name of the person, or null when the app did it by itself. */
    user: string | null;
    created_at: string | null;
};

type Props = {
    logs: Log[];
};

type Kind = { icon: LucideIcon; label: string; chip: string };

/** One icon per kind of action: the part of `action` before the dot. */
const KINDS: Record<string, Kind> = {
    order: {
        icon: ClipboardList,
        label: t('Order'),
        chip: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
    },
    payment: {
        icon: Wallet,
        label: t('Payment'),
        chip: 'bg-status-good/12 text-status-good-text',
    },
    stock: {
        icon: Warehouse,
        label: t('Stock'),
        chip: 'bg-status-warning/20 text-status-warning-text',
    },
    plan: {
        icon: ClipboardCheck,
        label: t('Purchase plan'),
        chip: 'bg-brand-orange/12 text-brand-orange',
    },
    pickup: {
        icon: PackageCheck,
        label: t('Pickup'),
        chip: 'bg-brand-orange/12 text-brand-orange',
    },
    trip: {
        icon: Truck,
        label: t('Driver'),
        chip: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
    },
    user: {
        icon: UserCog,
        label: t('Staff login'),
        chip: 'bg-muted text-muted-foreground',
    },
    vendor: {
        icon: Store,
        label: t('Vendor'),
        chip: 'bg-status-good/12 text-status-good-text',
    },
    purchase: {
        icon: PackagePlus,
        label: t('Purchase'),
        chip: 'bg-brand-orange/12 text-brand-orange',
    },
};

const OTHER: Kind = {
    icon: History,
    label: t('Other'),
    chip: 'bg-muted text-muted-foreground',
};

/** "orders.assigned" and "order.delivered" both belong to "order". */
function kindOf(action: string): Kind {
    const prefix = action.split('.')[0];

    return KINDS[prefix] ?? KINDS[prefix.replace(/s$/, '')] ?? OTHER;
}

/** Today's and yesterday's date as YYYY-MM-DD, on this device. */
function recentDays(): { today: string; yesterday: string } {
    const iso = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = new Date();
    const before = new Date(now);
    before.setDate(now.getDate() - 1);

    return { today: iso(now), yesterday: iso(before) };
}

export default function ActivityLog({ logs }: Props) {
    const [query, setQuery] = useState('');
    const [days] = useState(recentDays);

    const q = query.trim().toLowerCase();
    const visible =
        q === ''
            ? logs
            : logs.filter(
                  (log) =>
                      log.description.toLowerCase().includes(q) ||
                      (log.user ?? t('The app')).toLowerCase().includes(q) ||
                      kindOf(log.action).label.toLowerCase().includes(q),
              );

    // Newest first already; keep that order and cut it into days.
    const groups: { day: string; logs: Log[] }[] = [];

    for (const log of visible) {
        const day = log.created_at?.slice(0, 10) ?? '';
        const last = groups.at(-1);

        if (last && last.day === day) {
            last.logs.push(log);
        } else {
            groups.push({ day, logs: [log] });
        }
    }

    const dayTitle = (day: string) =>
        day === ''
            ? t('Date not known')
            : day === days.today
              ? t('Today')
              : day === days.yesterday
                ? t('Yesterday')
                : formatDayLong(day);

    return (
        <Page
            eyebrow={t('Setup')}
            title={t('Activity log')}
            description={t(
                'Who did what, newest first. Use it to check a change or find a mistake.',
            )}
        >
            <div className="relative">
                <Search
                    className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                />
                <Input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('Search by person or what happened')}
                    aria-label={t('Search the activity log')}
                    className="h-12 rounded-xl bg-card ps-12 pe-12 text-base [&::-webkit-search-cancel-button]:hidden"
                />
                {query !== '' && (
                    <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label={t('Clear search')}
                        className="absolute end-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                        <X className="size-5" />
                    </button>
                )}
            </div>

            {logs.length === 0 ? (
                <EmptyState
                    icon={History}
                    title={t('Nothing here yet')}
                    description={t(
                        'As people work in the app (orders, payments, stock), what they do is listed here.',
                    )}
                />
            ) : visible.length === 0 ? (
                <EmptyState
                    icon={Search}
                    title={t('Nothing found')}
                    description={t("Try another word, or a person's name.")}
                />
            ) : (
                <>
                    {groups.map((group) => (
                        <Panel key={group.day}>
                            <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
                                <h2 className="text-base font-bold">
                                    {dayTitle(group.day)}
                                </h2>
                                <p className="text-xs font-medium text-muted-foreground tabular-nums">
                                    {group.logs.length === 1
                                        ? t('1 entry')
                                        : t(':count entries', {
                                              count: group.logs.length,
                                          })}
                                </p>
                            </header>
                            <ul className="mt-3 divide-y border-t">
                                {group.logs.map((log) => (
                                    <LogRow key={log.id} log={log} />
                                ))}
                            </ul>
                        </Panel>
                    ))}

                    <p className="text-center text-xs text-muted-foreground">
                        {q === ''
                            ? t('Showing the latest :count entries.', {
                                  count: logs.length,
                              })
                            : t(
                                  ':count of the latest :count_a entries match.',
                                  {
                                      count: visible.length,
                                      count_a: logs.length,
                                  },
                              )}
                    </p>
                </>
            )}
        </Page>
    );
}

function LogRow({ log }: { log: Log }) {
    const kind = kindOf(log.action);
    const Icon = kind.icon;

    return (
        <li className="flex items-start gap-3 px-4 py-3.5 sm:px-6">
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                    kind.chip,
                )}
                title={kind.label}
            >
                <Icon className="size-5" aria-hidden="true" />
                <span className="sr-only">{kind.label}</span>
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold break-words">
                    {log.description}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <UserRound className="size-3.5" aria-hidden="true" />
                    <span className="font-medium">
                        {log.user ?? t('The app')}
                    </span>
                    <span aria-hidden="true">·</span>
                    {kind.label}
                </p>
            </div>
            <span className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums">
                {log.created_at ? formatTime(log.created_at) : ''}
            </span>
        </li>
    );
}

ActivityLog.layout = {
    breadcrumbs: [{ title: t('Activity log'), href: activityIndex() }],
};
