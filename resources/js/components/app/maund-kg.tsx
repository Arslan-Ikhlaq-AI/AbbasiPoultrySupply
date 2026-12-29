import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { POULTRY } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/**
 * "Maund / Kg": the heading over broiler figures written "10 / 400"
 * (formatSlashQty). Maund stays on the left in Urdu too, as in the figures.
 * Nothing for the types that are not dealt in maund.
 */
export function MaundKgHeading({
    type,
    className,
}: {
    type: PoultryType;
    className?: string;
}) {
    if (POULTRY[type].tradeUnit !== 'maund') {
        return null;
    }

    return (
        <span
            dir="ltr"
            className={cn(
                'inline-block text-sm font-semibold whitespace-nowrap text-muted-foreground',
                className,
            )}
        >
            <bdi>{t('Maund')}</bdi> / <bdi>{t('Kg')}</bdi>
        </span>
    );
}
