import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    Ban,
    CheckCircle2,
    CircleDashed,
    Clock,
    PackageCheck,
    Smartphone,
    Truck,
    XCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { OrderStatus, PaymentStatus, PickupStatus } from '@/types/app';

export type Tone = 'good' | 'warning' | 'critical' | 'info' | 'muted';

const tones: Record<Tone, string> = {
    good: 'bg-status-good/12 text-status-good-text',
    warning: 'bg-status-warning/20 text-status-warning-text',
    critical: 'bg-status-critical/12 text-status-critical-text',
    info: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
    muted: 'bg-muted text-muted-foreground',
};

/**
 * A small coloured status label. Always pairs a colour with an icon and a
 * word, so it reads without relying on colour alone.
 */
export function Pill({
    tone = 'muted',
    icon: Icon,
    children,
    className,
}: {
    tone?: Tone;
    icon?: LucideIcon;
    children: ReactNode;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap',
                tones[tone],
                className,
            )}
        >
            {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
            {children}
        </span>
    );
}

const orderStatus: Record<
    OrderStatus,
    { tone: Tone; icon: LucideIcon; label: string }
> = {
    needs_confirmation: {
        tone: 'warning',
        icon: AlertTriangle,
        label: t('Needs checking'),
    },
    pending: { tone: 'muted', icon: Clock, label: t('Pending') },
    collected: { tone: 'info', icon: PackageCheck, label: t('Collected') },
    in_transit: { tone: 'info', icon: Truck, label: t('On the way') },
    delivered: { tone: 'good', icon: CheckCircle2, label: t('Delivered') },
    partially_delivered: {
        tone: 'warning',
        icon: CircleDashed,
        label: t('Partly delivered'),
    },
    failed: { tone: 'critical', icon: XCircle, label: t('Failed') },
    cancelled: { tone: 'muted', icon: Ban, label: t('Cancelled') },
};

export function OrderStatusPill({ status }: { status: OrderStatus }) {
    const s = orderStatus[status];

    return (
        <Pill tone={s.tone} icon={s.icon}>
            {s.label}
        </Pill>
    );
}

const paymentStatus: Record<PaymentStatus, { tone: Tone; label: string }> = {
    paid: { tone: 'good', label: t('Paid') },
    partial: { tone: 'warning', label: t('Part paid') },
    unpaid: { tone: 'critical', label: t('Not paid') },
};

export function PaymentPill({ status }: { status: PaymentStatus | null }) {
    if (!status) {
        return null;
    }

    const s = paymentStatus[status];

    return <Pill tone={s.tone}>{s.label}</Pill>;
}

export function PickupStatusPill({ status }: { status: PickupStatus }) {
    return status === 'collected' ? (
        <Pill tone="good" icon={PackageCheck}>
            {t('Collected')}
        </Pill>
    ) : status === 'cancelled' ? (
        <Pill tone="muted" icon={Ban}>
            {t('Cancelled')}
        </Pill>
    ) : (
        <Pill tone="muted" icon={Clock}>
            {t('To collect')}
        </Pill>
    );
}

/**
 * Work that is on the driver's phone. Giving work to a driver puts it there
 * at once, so there is no "not sent" state to show: what still waits says why
 * (it needs a rate, or it needs checking).
 */
export function OnPhonePill() {
    return (
        <Pill tone="good" icon={Smartphone}>
            {t("On driver's phone")}
        </Pill>
    );
}
