import { router } from '@inertiajs/react';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { parseLocalDate } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { rangeLabel } from './types';

/** A local date as YYYY-MM-DD. */
function iso(date: Date): string {
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${m}-${d}`;
}

/** The last `days` days up to today: "Last 10 days" is today and the 9 before it. */
export function lastDays(today: string, days: number): string {
    const now = parseLocalDate(today);

    return iso(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1),
    );
}

/** Quick ways to fill in the two dates. */
export function shortcuts(
    today: string,
): { label: string; from: string; to: string }[] {
    const now = parseLocalDate(today);
    const y = now.getFullYear();
    const m = now.getMonth();
    // Monday of this week.
    const monday = new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7));

    return [
        { label: t('Today'), from: today, to: today },
        { label: t('This week'), from: iso(monday), to: today },
        { label: t('This month'), from: iso(new Date(y, m, 1)), to: today },
        {
            label: t('Last month'),
            from: iso(new Date(y, m - 1, 1)),
            to: iso(new Date(y, m, 0)),
        },
        { label: t('This year'), from: iso(new Date(y, 0, 1)), to: today },
    ];
}

/**
 * From and To dates. Every change is a normal page visit, so the address
 * can be shared or bookmarked.
 */
export function RangeFilter({
    from,
    to,
    today,
    url,
    presets = [],
}: {
    from: string;
    to: string;
    today: string;
    /** The page's address for two dates. */
    url: (range: { from: string; to: string }) => string;
    /** Extra quick dates shown first (e.g. "Last 10 days"). */
    presets?: { label: string; from: string; to: string }[];
}) {
    const go = (next: { from: string; to: string }) => {
        router.get(
            url({
                from: next.from,
                to: next.to < next.from ? next.from : next.to,
            }),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    return (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5 print:hidden">
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex min-w-0 basis-full items-center gap-3 lg:basis-auto lg:pe-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
                        <CalendarDays className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <p className="text-base font-bold" aria-live="polite">
                            {rangeLabel(from, to)}
                        </p>
                        <p className="text-xs font-medium text-muted-foreground">
                            {t('Date range')}
                        </p>
                    </div>
                </div>

                <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold text-muted-foreground">
                    {t('From')}
                    <Input
                        type="date"
                        value={from}
                        max={today}
                        required
                        onChange={(e) =>
                            e.target.value && go({ from: e.target.value, to })
                        }
                        className="h-11 rounded-xl text-foreground"
                    />
                </label>
                <ArrowRight
                    className="mb-3.5 hidden size-4 shrink-0 text-muted-foreground sm:block rtl:rotate-180"
                    aria-hidden="true"
                />
                <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold text-muted-foreground">
                    {t('To')}
                    <Input
                        type="date"
                        value={to}
                        min={from}
                        max={today}
                        required
                        onChange={(e) =>
                            e.target.value && go({ from, to: e.target.value })
                        }
                        className="h-11 rounded-xl text-foreground"
                    />
                </label>
            </div>

            <div
                role="group"
                aria-label={t('Quick dates')}
                className="flex flex-wrap gap-2"
            >
                {[...presets, ...shortcuts(today)].map((s) => {
                    const active = s.from === from && s.to === to;

                    return (
                        <button
                            key={s.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => go(s)}
                            className={cn(
                                'h-9 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                active
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                            )}
                        >
                            {s.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
