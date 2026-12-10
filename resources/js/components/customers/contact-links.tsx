import { MessageCircle, Phone } from 'lucide-react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * Call and WhatsApp shortcuts for a customer's phone number.
 * `phone` is the stored number: digits only, with the country code.
 */
export function ContactLinks({
    phone,
    name,
    labels = false,
    className,
}: {
    phone: string;
    name: string;
    /** Show the words "Call" and "WhatsApp" next to the icons. */
    labels?: boolean;
    className?: string;
}) {
    const base = cn(
        'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
        labels ? 'px-4' : 'w-11',
    );

    return (
        <div className={cn('flex items-center gap-2', className)}>
            <a
                href={`tel:+${phone}`}
                className={cn(base, 'text-foreground')}
                title={t('Call :name', { name })}
            >
                <Phone className="size-4.5" aria-hidden="true" />
                {labels ? (
                    t('Call')
                ) : (
                    <span className="sr-only">{t('Call :name', { name })}</span>
                )}
            </a>
            <a
                href={`https://wa.me/${phone}`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(base, 'text-[#128c4b] dark:text-[#3ddc84]')}
                title={t('Message :name on WhatsApp', { name })}
            >
                <MessageCircle className="size-4.5" aria-hidden="true" />
                {labels ? (
                    t('WhatsApp')
                ) : (
                    <span className="sr-only">
                        {t('Message :name on WhatsApp', { name })}
                    </span>
                )}
            </a>
        </div>
    );
}
