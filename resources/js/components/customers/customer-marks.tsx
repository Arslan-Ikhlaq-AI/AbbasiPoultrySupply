import { MessageCircle } from 'lucide-react';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Small green marker: this customer first came in through WhatsApp. */
export function WhatsAppMark() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#25d366]/12 px-2 py-0.5 text-[11px] font-semibold text-[#128c4b] dark:text-[#3ddc84]">
            <MessageCircle className="size-3" aria-hidden="true" />
            {t('WhatsApp')}
        </span>
    );
}

/**
 * What the customer owes, in words: "Owes Rs 50,000", "Advance Rs 2,000"
 * (they paid more than they owe) or "Nothing owed".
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
                {t('Owes :balance', { balance: formatRupees(balance) })}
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
            {t('Nothing owed')}
        </span>
    );
}
