import { CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react';
import { t } from '@/lib/i18n';
import { formatQty } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Pickup } from '@/types/app';

/** Collected minus planned, rounded to 2 decimals; null while not collected. */
export function collectedDifference(item: Pickup): number | null {
    if (item.status !== 'collected' || item.collected_quantity === null) {
        return null;
    }

    return Math.round((item.collected_quantity - item.quantity) * 100) / 100;
}

/**
 * "Exact", "10 kg short" or "5 kg extra": how the collected amount compares
 * with the plan. Colour, icon and word together, so it reads without colour.
 */
export function QuantityDifference({
    type,
    difference,
    className,
}: {
    type: PoultryType;
    difference: number;
    className?: string;
}) {
    const base =
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap tabular-nums';

    if (difference === 0) {
        return (
            <span
                className={cn(
                    base,
                    'bg-status-good/12 text-status-good-text',
                    className,
                )}
            >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {t('Exact')}
            </span>
        );
    }

    if (difference < 0) {
        return (
            <span
                className={cn(
                    base,
                    'bg-status-warning/20 text-status-warning-text',
                    className,
                )}
            >
                <TrendingDown className="size-3.5" aria-hidden="true" />
                {t(':quantity short', {
                    quantity: formatQty(type, -difference),
                })}
            </span>
        );
    }

    return (
        <span
            className={cn(
                base,
                'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
                className,
            )}
        >
            <TrendingUp className="size-3.5" aria-hidden="true" />
            {t(':quantity extra', { quantity: formatQty(type, difference) })}
        </span>
    );
}
