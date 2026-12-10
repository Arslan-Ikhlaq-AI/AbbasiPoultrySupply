import { MessageCircle, Phone } from 'lucide-react';
import { t } from '@/lib/i18n';

const base =
    'flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border bg-card px-3 text-base font-bold transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

/** Big "Call" (and optionally "WhatsApp") buttons for the driver's phone. */
export function ContactButtons({
    phone,
    name,
    whatsapp = false,
}: {
    /** Digits with the country code, e.g. 923001234567. */
    phone: string;
    name: string;
    whatsapp?: boolean;
}) {
    return (
        <div className="flex gap-2">
            <a href={`tel:+${phone}`} className={base}>
                <Phone className="size-5 shrink-0" aria-hidden="true" />
                {t('Call')}
                <span className="sr-only"> {name}</span>
            </a>
            {whatsapp && (
                <a
                    href={`https://wa.me/${phone}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${base} text-[#128c4b] dark:text-[#3ddc84]`}
                >
                    <MessageCircle
                        className="size-5 shrink-0"
                        aria-hidden="true"
                    />
                    {t('WhatsApp')}
                    <span className="sr-only"> {name}</span>
                </a>
            )}
        </div>
    );
}
