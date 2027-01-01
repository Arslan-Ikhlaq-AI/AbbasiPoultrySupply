import { Link2, Globe, MessageCircle, Truck } from 'lucide-react';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Small marker: this customer or order came in through WhatsApp (green), the website (blue), an order link or a driver. */
export function SourceMark({
    source,
}: {
    source: 'manual' | 'whatsapp' | 'website' | 'link' | 'driver';
}) {
    if (source === 'manual') {
        return null;
    }

    if (source === 'link') {
        return (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-orange/12 px-2 py-0.5 text-[11px] font-semibold text-brand-orange">
                <Link2 className="size-3" aria-hidden="true" />
                {t('Order link')}
            </span>
        );
    }

    if (source === 'driver') {
        return (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-orange/12 px-2 py-0.5 text-[11px] font-semibold text-brand-orange">
                <Truck className="size-3" aria-hidden="true" />
                {t('Sold by driver')}
            </span>
        );
    }

    if (source === 'website') {
        return (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2563eb]/12 px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8] dark:text-[#8ab4ff]">
                <Globe className="size-3" aria-hidden="true" />
                {t('Website')}
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#25d366]/12 px-2 py-0.5 text-[11px] font-semibold text-[#128c4b] dark:text-[#3ddc84]">
            <MessageCircle className="size-3" aria-hidden="true" />
            {t('WhatsApp')}
        </span>
    );
}

/**
 * What the customer owes, in words: "Owes Rs 50,000", "Advance Rs 2,000"
 * (they paid more than they owe) or "Nothing receivable".
 */
export function BalanceLabel({
    balance,
    className,
}: {
    balance: number;
    className?: string;
}) {
    if (balance > 0) {
        return (
            <span
                className={cn(
                    'font-bold text-status-critical-text tabular-nums',
                    className,
                )}
            >
                {t('Receivable :balance', { balance: formatRupees(balance) })}
            </span>
        );
    }

    if (balance < 0) {
        return (
            <span
                className={cn(
                    'font-bold text-status-good-text tabular-nums',
                    className,
                )}
            >
                {t('Advance :balance', { balance: formatRupees(-balance) })}
            </span>
        );
    }

    return (
        <span className={cn('font-semibold text-muted-foreground', className)}>
            {t('Nothing receivable')}
        </span>
    );
}
