import type { LucideIcon } from 'lucide-react';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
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
                vs {period}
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
                'relative overflow-hidden rounded-2xl border p-5 shadow-[0_1px_2px_rgba(11,21,48,0.04),0_8px_24px_-12px_rgba(11,21,48,0.08)]',
                featured
                    ? 'border-transparent bg-gradient-to-br from-[#0f2a5f] via-[#13306b] to-[#1d4291] text-white'
                    : 'bg-card text-card-foreground',
            )}
        >
            {featured && (
                <>
                    <div className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full bg-brand-orange/30 blur-2xl" />
                    <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-1 bg-gradient-to-r from-brand-orange to-brand-gold" />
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
                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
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
