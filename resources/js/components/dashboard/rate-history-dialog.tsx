import { router } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    TrendingDown,
    TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { formatDayMedium, formatNumber } from '@/lib/format';
import { dateLocale, t } from '@/lib/i18n';
import {
    formatTradeRate,
    POULTRY_TYPES,
    rateSuffix,
    toTradeRate,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';

export type RateHistory = {
    /** "2026-12" */
    month: string;
    prev: string | null;
    next: string | null;
    /** Newest day first. */
    days: {
        date: string;
        rates: Record<
            PoultryType,
            {
                /** In force that day (set that day or carried on). */
                rate: number | null;
                /** Someone set it on this day. */
                set: boolean;
                /** Up or down from the day before, when it was set. */
                change: number | null;
            }
        >;
        set_by: string[];
    }[];
};

const monthFormat = new Intl.DateTimeFormat(dateLocale, {
    month: 'long',
    year: 'numeric',
});

function monthLabel(month: string): string {
    const [y, m] = month.split('-').map(Number);

    return monthFormat.format(new Date(y, m - 1, 1));
}

/**
 * The selling rate customers paid on each day, a month at a time.
 * Loaded from the server only when it is opened.
 */
export function RateHistoryDialog({
    open,
    onOpenChange,
    history,
    today,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    history: RateHistory | undefined;
    today: string;
}) {
    const [loading, setLoading] = useState(false);

    const load = (month?: string) =>
        router.get(
            dashboard.url(month ? { query: { history: month } } : undefined),
            {},
            {
                only: ['rate_history'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
        );

    useEffect(() => {
        if (open && !history) {
            load();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-xl">
                        {t('Selling rate history')}
                    </DialogTitle>
                    <DialogDescription>
                        {t(
                            'The standard rate customers paid on each day. Grey means it was not changed that day.',
                        )}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex items-center justify-between gap-2 rounded-xl border p-1.5">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-10 rounded-lg"
                        disabled={!history?.prev || loading}
                        onClick={() => history?.prev && load(history.prev)}
                        aria-label={t('Previous month')}
                    >
                        <ChevronLeft className="rtl:rotate-180" />
                    </Button>
                    <p className="flex items-center gap-2 font-bold">
                        {loading && <Spinner />}
                        {history ? monthLabel(history.month) : t('Loading…')}
                    </p>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-10 rounded-lg"
                        disabled={!history?.next || loading}
                        onClick={() => history?.next && load(history.next)}
                        aria-label={t('Next month')}
                    >
                        <ChevronRight className="rtl:rotate-180" />
                    </Button>
                </div>

                {history && (
                    <div
                        className={cn(
                            'overflow-x-auto rounded-xl border',
                            loading && 'opacity-60',
                        )}
                    >
                        <table className="w-full text-sm">
                            <thead className="bg-muted/60 text-xs text-muted-foreground">
                                <tr>
                                    <th className="px-3 py-2.5 text-start font-semibold">
                                        {t('Date')}
                                    </th>
                                    {POULTRY_TYPES.map((type) => (
                                        <th
                                            key={type.value}
                                            className="px-3 py-2.5 text-end font-semibold"
                                        >
                                            <span className="inline-flex items-center gap-1.5">
                                                <span
                                                    className={cn(
                                                        'size-2 rounded-full',
                                                        type.dot,
                                                    )}
                                                />
                                                {type.label}
                                                <span className="font-normal">
                                                    {rateSuffix(type.value)}
                                                </span>
                                            </span>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {history.days.map((day) => (
                                    <tr
                                        key={day.date}
                                        className={cn(
                                            day.date === today &&
                                                'bg-brand-orange/[0.06]',
                                        )}
                                    >
                                        <td className="px-3 py-2.5 align-top">
                                            <p className="font-semibold whitespace-nowrap">
                                                {day.date === today
                                                    ? t('Today')
                                                    : formatDayMedium(day.date)}
                                            </p>
                                            {day.set_by.length > 0 && (
                                                <p className="text-xs text-muted-foreground">
                                                    {t('by :name', {
                                                        name: day.set_by.join(
                                                            ', ',
                                                        ),
                                                    })}
                                                </p>
                                            )}
                                        </td>
                                        {POULTRY_TYPES.map((type) => {
                                            const cell = day.rates[type.value];

                                            return (
                                                <td
                                                    key={type.value}
                                                    className="px-3 py-2.5 text-end align-top tabular-nums"
                                                >
                                                    {cell.rate === null ? (
                                                        <span className="text-muted-foreground">
                                                            —
                                                        </span>
                                                    ) : (
                                                        <span
                                                            className={cn(
                                                                cell.set
                                                                    ? 'font-bold'
                                                                    : 'text-muted-foreground',
                                                            )}
                                                        >
                                                            {formatTradeRate(
                                                                type.value,
                                                                cell.rate,
                                                            )}
                                                        </span>
                                                    )}
                                                    {cell.change !== null &&
                                                        cell.change !== 0 && (
                                                            <Change
                                                                value={toTradeRate(
                                                                    type.value,
                                                                    cell.change,
                                                                )}
                                                            />
                                                        )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Change({ value }: { value: number }) {
    const up = value > 0;
    const Icon = up ? TrendingUp : TrendingDown;

    return (
        <span
            className={cn(
                'flex items-center justify-end gap-0.5 text-xs font-semibold',
                up ? 'text-status-good-text' : 'text-status-critical-text',
            )}
        >
            <Icon className="size-3.5" />
            {up ? '+' : '−'}
            {formatNumber(Math.abs(value))}
        </span>
    );
}
