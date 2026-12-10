import { router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import { CheckCircle2, PackageCheck, RefreshCw, Wallet } from 'lucide-react';
import { useState } from 'react';
import { formatDayLong, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Trip } from '@/types/app';

export type TaskSummary = {
    pickups_total: number;
    pickups_done: number;
    deliveries_total: number;
    deliveries_done: number;
    cash_collected: number;
};

/** Top of the driver's screen: the vehicle, the day, and how far along they are. */
export function TaskHeader({
    trip,
    date,
    summary,
}: {
    trip: Trip;
    date: string;
    summary: TaskSummary;
}) {
    const [refreshing, setRefreshing] = useState(false);

    return (
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#2a56b8] via-[#3161c6] to-[#4676d8] p-5 text-white shadow-lg">
            <div className="pointer-events-none absolute -end-10 -top-10 size-36 rounded-full bg-brand-orange/30 blur-2xl" />
            <div className="pointer-events-none absolute start-0 end-0 bottom-0 h-1 bg-gradient-to-r from-brand-orange to-brand-gold" />

            <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-white/75">
                        {formatDayLong(date)}
                    </p>
                    <p className="mt-1 text-3xl leading-tight font-bold tracking-wide">
                        {trip.vehicle.plate_number}
                    </p>
                    <p className="truncate text-base text-white/75">
                        {trip.vehicle.name} · {trip.driver.name}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() =>
                        router.reload({
                            onStart: () => setRefreshing(true),
                            onFinish: () => setRefreshing(false),
                        })
                    }
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 transition-colors hover:bg-white/20 focus-visible:ring-[3px] focus-visible:ring-white/60 focus-visible:outline-none"
                    aria-label={t('Check for new work')}
                    title={t('Check for new work')}
                >
                    <RefreshCw
                        className={cn('size-5', refreshing && 'animate-spin')}
                        aria-hidden="true"
                    />
                </button>
            </div>

            <div className="relative mt-5 grid gap-4">
                <Progress
                    icon={PackageCheck}
                    label={t('Collected')}
                    done={summary.pickups_done}
                    total={summary.pickups_total}
                />
                <Progress
                    icon={CheckCircle2}
                    label={t('Delivered')}
                    done={summary.deliveries_done}
                    total={summary.deliveries_total}
                />
                <div className="flex items-center justify-between gap-3 rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/15">
                    <span className="flex items-center gap-2 text-base font-semibold text-white/85">
                        <Wallet
                            className="size-5 text-brand-gold"
                            aria-hidden="true"
                        />
                        {t('Money collected')}
                    </span>
                    <span className="text-2xl font-bold tabular-nums">
                        {formatRupees(summary.cash_collected)}
                    </span>
                </div>
            </div>
        </section>
    );
}

/** One block per stop, filled in as the stops are finished. */
function Progress({
    icon: Icon,
    label,
    done,
    total,
}: {
    icon: LucideIcon;
    label: string;
    done: number;
    total: number;
}) {
    return (
        <div>
            <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-base font-semibold text-white/85">
                    <Icon
                        className="size-5 text-brand-gold"
                        aria-hidden="true"
                    />
                    {label}
                </span>
                <span dir="ltr" className="text-xl font-bold tabular-nums">
                    {done}
                    <span className="text-white/60"> / {total}</span>
                </span>
            </div>
            <div
                className="mt-2 flex gap-1"
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
            >
                {total === 0 ? (
                    <span className="h-2.5 flex-1 rounded-full bg-white/15" />
                ) : (
                    Array.from({ length: total }, (_, i) => (
                        <span
                            key={i}
                            className={cn(
                                'h-2.5 min-w-0 flex-1 rounded-full',
                                i < done ? 'bg-brand-gold' : 'bg-white/20',
                            )}
                        />
                    ))
                )}
            </div>
        </div>
    );
}
