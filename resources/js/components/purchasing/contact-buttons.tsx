import { MessageCircle, Phone } from 'lucide-react';
import { cn } from '@/lib/utils';

const RATE_REQUEST =
    "Assalam o Alaikum! Please send today's rate like this: RATE 520 QTY 1500";

/** Call and WhatsApp shortcuts for a vendor's phone number. */
export function ContactButtons({
    phone,
    name,
    className,
}: {
    phone: string;
    name: string;
    className?: string;
}) {
    const base =
        'inline-flex size-8 items-center justify-center rounded-lg border bg-card transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

    return (
        <div className={cn('flex items-center gap-1.5', className)}>
            <a
                href={`tel:+${phone}`}
                className={cn(base, 'text-foreground')}
                title={`Call ${name}`}
            >
                <Phone className="size-4" aria-hidden="true" />
                <span className="sr-only">Call {name}</span>
            </a>
            <a
                href={`https://wa.me/${phone}?text=${encodeURIComponent(RATE_REQUEST)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(base, 'text-[#128c4b] dark:text-[#3ddc84]')}
                title={`Message ${name} on WhatsApp`}
            >
                <MessageCircle className="size-4" aria-hidden="true" />
                <span className="sr-only">Message {name} on WhatsApp</span>
            </a>
        </div>
    );
}
