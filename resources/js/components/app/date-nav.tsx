import { Link, router } from '@inertiajs/react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayLong, formatDayMedium, formatDayShort } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { DateNavProps } from '@/types/app';

/**
 * "One day at a time" bar: previous day, the date, a date picker, Today, next day.
 * `href` builds the page URL for a given date.
 */
export function DateNav({
    date,
    today,
    prevDate,
    nextDate,
    href,
    allowFuture = true,
    todayLabel = t('Today'),
    otherLabel,
}: DateNavProps & {
    href: (date: string) => string;
    /** Set false for pages about the past only (rates, reports). */
    allowFuture?: boolean;
    todayLabel?: string;
    otherLabel?: string;
}) {
    const isToday = date === today;
    const nextDisabled = !allowFuture && date >= today;

    return (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-2 pe-3 shadow-card sm:gap-3">
            <Button
                variant="ghost"
                size="icon"
                asChild
                className="size-11 rounded-xl"
            >
                <Link
                    href={href(prevDate)}
                    preserveScroll
                    aria-label={t('Previous day')}
                >
                    <ChevronLeft className="size-5" />
                </Link>
            </Button>

            {/* On a phone the date box already shows the day, so the label is left out. */}
            <div className="hidden min-w-0 flex-1 items-center gap-3 sm:flex">
                <span className="hidden size-10 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange sm:flex">
                    <CalendarDays className="size-5" />
                </span>
                <div className="min-w-0">
                    <p className="truncate text-base font-bold">
                        <span className="lg:hidden">
                            {formatDayShort(date)}
                        </span>
                        <span className="hidden lg:inline">
                            {formatDayLong(date)}
                        </span>
                    </p>
                    <p className="text-xs font-medium text-muted-foreground">
                        {isToday
                            ? todayLabel
                            : (otherLabel ??
                              (date > today ? t('Coming day') : t('Past day')))}
                    </p>
                </div>
            </div>

            <Input
                type="date"
                value={date}
                max={allowFuture ? undefined : today}
                onChange={(e) =>
                    e.target.value &&
                    router.get(
                        href(e.target.value),
                        {},
                        { preserveScroll: true },
                    )
                }
                className="h-11 min-w-0 flex-1 rounded-xl sm:w-auto sm:flex-none"
                aria-label={t('Pick a date')}
            />

            {!isToday && (
                <Button
                    variant="outline"
                    asChild
                    className="h-11 rounded-xl px-4 font-semibold"
                >
                    <Link href={href(today)}>{t('Today')}</Link>
                </Button>
            )}

            <Button
                variant="ghost"
                size="icon"
                asChild={!nextDisabled}
                disabled={nextDisabled}
                className="size-11 rounded-xl"
            >
                {nextDisabled ? (
                    <ChevronRight className="size-5" />
                ) : (
                    <Link
                        href={href(nextDate)}
                        preserveScroll
                        aria-label={t('Next day')}
                    >
                        <ChevronRight className="size-5" />
                    </Link>
                )}
            </Button>
        </div>
    );
}

/**
 * The same day switcher in one compact control, for a toolbar:
 * "‹  Tue, 8 Dec 2026  ›". Pressing the date opens the calendar.
 */
export function DateStepper({
    date,
    today,
    prevDate,
    nextDate,
    href,
    allowFuture = true,
    className,
}: DateNavProps & {
    href: (date: string) => string;
    /** Set false for pages about the past only (rates, reports). */
    allowFuture?: boolean;
    className?: string;
}) {
    const isToday = date === today;
    const nextDisabled = !allowFuture && date >= today;
    const arrow =
        'flex size-11 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

    return (
        <div className={cn('flex items-center gap-2', className)}>
            {!isToday && (
                <Button
                    variant="ghost"
                    asChild
                    className="h-11 rounded-xl px-3 font-semibold text-primary"
                >
                    <Link href={href(today)} preserveScroll>
                        {t('Today')}
                    </Link>
                </Button>
            )}

            <div className="flex h-11 min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border bg-card shadow-xs sm:flex-none">
                <Link
                    href={href(prevDate)}
                    preserveScroll
                    className={arrow}
                    aria-label={t('Previous day')}
                >
                    <ChevronLeft className="size-4.5" />
                </Link>

                <label className="relative flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 border-x px-3 text-sm font-semibold transition-colors hover:bg-muted/60">
                    <CalendarDays
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="truncate tabular-nums">
                        {formatDayMedium(date)}
                    </span>
                    <input
                        type="date"
                        value={date}
                        max={allowFuture ? undefined : today}
                        onClick={(e) => e.currentTarget.showPicker?.()}
                        onChange={(e) =>
                            e.target.value &&
                            router.get(
                                href(e.target.value),
                                {},
                                { preserveScroll: true },
                            )
                        }
                        className="absolute inset-0 cursor-pointer opacity-0"
                        aria-label={t('Pick a date')}
                    />
                </label>

                {nextDisabled ? (
                    <span
                        className={cn(arrow, 'pointer-events-none opacity-35')}
                        aria-hidden="true"
                    >
                        <ChevronRight className="size-4.5" />
                    </span>
                ) : (
                    <Link
                        href={href(nextDate)}
                        preserveScroll
                        className={arrow}
                        aria-label={t('Next day')}
                    >
                        <ChevronRight className="size-4.5" />
                    </Link>
                )}
            </div>
        </div>
    );
}
