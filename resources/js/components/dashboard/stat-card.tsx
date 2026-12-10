import type { LucideIcon } from 'lucide-react';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Delta = {
    /** Signed percentage change, e.g. 14.5 or -3.2 */
    percent: number;
    /** Is an increase good for this metric? */
    upIsGood?: boolean;
    period: string;
};

type Props = {
    label: string;
    value: string;
    icon: LucideIcon;
    delta?: Delta;
    footnote?: string;
    featured?: boolean;
};

function DeltaLine({ delta, featured }: { delta: Delta; featured: boolean }) {
    const { percent, upIsGood = true, period } = delta;
    const rounded = Math.round(percent * 10) / 10;
    const flat = rounded === 0;
    const good = flat ? null : rounded > 0 === upIsGood;
    const Icon = flat ? Minus : rounded > 0 ? TrendingUp : TrendingDown;

    return (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-medium">
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold',
                    featured
                        ? 'bg-white/15 text-white'
                        : good === null
                          ? 'bg-muted text-muted-foreground'
                          : good
                            ? 'bg-status-good/10 text-status-good-text'
                            : 'bg-status-critical/10 text-status-critical-text',
                )}
            >
                <Icon className="size-3.5" aria-hidden="true" />
                {rounded > 0 ? '+' : ''}
                {rounded}%
            </span>
            <span
                className={featured ? 'text-white/70' : 'text-muted-foreground'}
            >
                {t('vs :period', { period })}
            </span>
        </p>
    );
}

export function StatCard({
    label,
    value,
    icon: Icon,
    delta,
    footnote,
    featured = false,
}: Props) {
    return (
        <div
            className={cn(
                'group relative overflow-hidden rounded-2xl border p-5 shadow-card transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-card-hover',
                featured
                    ? 'border-transparent bg-gradient-to-br from-[#2a56b8] via-[#3161c6] to-[#4676d8] text-white'
                    : 'bg-card text-card-foreground',
            )}
        >
            {featured && (
                <>
                    <div className="pointer-events-none absolute -end-10 -top-10 size-36 rounded-full bg-brand-orange/30 blur-2xl" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-brand-orange to-brand-gold" />
                </>
            )}
            <div className="relative flex items-start justify-between gap-3">
                <p
                    className={cn(
                        'text-sm font-semibold',
                        featured ? 'text-white/80' : 'text-muted-foreground',
                    )}
                >
                    {label}
                </p>
                <span
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105',
                        featured
                            ? 'bg-white/10 text-brand-gold ring-1 ring-white/15'
                            : 'bg-brand-orange/10 text-brand-orange',
                    )}
                >
                    <Icon className="size-5" aria-hidden="true" />
                </span>
            </div>
            <p className="relative mt-1 text-[1.75rem] leading-tight font-bold">
                {value}
            </p>
            {delta && <DeltaLine delta={delta} featured={featured} />}
            {footnote && (
                <p
                    className={cn(
                        'mt-3 text-xs font-medium',
                        featured ? 'text-white/70' : 'text-muted-foreground',
                    )}
                >
                    {footnote}
                </p>
            )}
        </div>
    );
}
