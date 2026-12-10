import { MessageCircle, Phone } from 'lucide-react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** The first line of a rate message, one per poultry type. */
export const RATE_TEMPLATES = [
    'BROILER 20800 MAUND',
    'BREEDER 410',
    'LAYER 350',
];

/**
 * A complete rate message: the type and today's rate, then the farm to
 * collect from. Each line with what it means.
 */
export const RATE_MESSAGE_LINES: { line: string; explain: string }[] = [
    { line: 'BROILER 20800 MAUND', explain: t("Type and today's rate") },
    { line: 'FARM Al-Noor Farm', explain: t('Farm name') },
    { line: 'ADDRESS Sheikhupura Road', explain: t('Farm address') },
    { line: 'CONTACT 0300 1234567', explain: t('Farm contact number') },
];

export const RATE_MESSAGE = RATE_MESSAGE_LINES.map((l) => l.line).join('\n');

const RATE_REQUEST =
    "Assalam o Alaikum! Please send today's rate and the farm like this:\n\n" +
    'BROILER 20800 MAUND\n' +
    'FARM (farm name)\n' +
    'ADDRESS (farm address)\n' +
    'CONTACT (farm phone number)\n\n' +
    'Breeder: BREEDER 410\n' +
    'Layer: LAYER 350';

/** Call and WhatsApp shortcuts for a vendor's phone number. */
export function ContactButtons({
    phone,
    name,
    message = RATE_REQUEST,
    className,
}: {
    phone: string;
    name: string;
    /** Text that is pre-filled in WhatsApp. */
    message?: string;
    className?: string;
}) {
    const base =
        'inline-flex size-10 items-center justify-center rounded-xl border bg-card transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

    return (
        <div className={cn('flex shrink-0 items-center gap-1.5', className)}>
            <a
                href={`tel:+${phone}`}
                className={cn(base, 'text-foreground')}
                title={t('Call :name', { name })}
            >
                <Phone className="size-4.5" aria-hidden="true" />
                <span className="sr-only">{t('Call :name', { name })}</span>
            </a>
            <a
                href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(base, 'text-[#128c4b] dark:text-[#3ddc84]')}
                title={t('Message :name on WhatsApp', { name })}
            >
                <MessageCircle className="size-4.5" aria-hidden="true" />
                <span className="sr-only">
                    {t('Message :name on WhatsApp', { name })}
                </span>
            </a>
        </div>
    );
}
