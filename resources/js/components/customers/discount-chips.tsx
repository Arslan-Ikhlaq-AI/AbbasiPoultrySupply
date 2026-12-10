import { BadgePercent } from 'lucide-react';
import { formatRate } from '@/lib/format';
import { t } from '@/lib/i18n';
import { POULTRY, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { CustomerDiscount, CustomerDiscounts } from '@/types/app';

const PER: Record<CustomerDiscount['unit'], string> = {
    kg: t('/kg'),
    maund: t('/maund'),
    piece: t('/pc'),
};

/** "Rs 50/maund": a customer's usual discount the way it was typed. */
export function discountText(discount: CustomerDiscount): string {
    return `${formatRate(discount.amount)}${PER[discount.unit]}`;
}

/** The types this customer gets a discount on. */
export function discountedTypes(
    discounts: CustomerDiscounts | undefined,
): PoultryType[] {
    return POULTRY_TYPES.filter(
        (p) => (discounts?.[p.value].amount ?? 0) > 0,
    ).map((p) => p.value);
}

/** Small coloured chips: "Broiler Rs 50/maund off". Nothing when there is no discount. */
export function DiscountChips({
    discounts,
    empty,
    className,
}: {
    discounts: CustomerDiscounts;
    /** Shown when there is no discount at all. */
    empty?: string;
    className?: string;
}) {
    const types = discountedTypes(discounts);

    if (types.length === 0) {
        return empty ? (
            <span className="text-xs text-muted-foreground">{empty}</span>
        ) : null;
    }

    return (
        <span className={cn('flex flex-wrap gap-1.5', className)}>
            {types.map((type) => (
                <span
                    key={type}
                    className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums',
                        POULTRY[type].chip,
                    )}
                >
                    <BadgePercent className="size-3.5" aria-hidden="true" />
                    {POULTRY[type].label} {discountText(discounts[type])}
                </span>
            ))}
        </span>
    );
}
