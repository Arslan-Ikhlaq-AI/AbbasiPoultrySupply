import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    Ban,
    CheckCircle2,
    CircleDashed,
    Hourglass,
    XCircle,
} from 'lucide-react';
import { Pill } from '@/components/app';
import type { Tone } from '@/components/app';
import { t } from '@/lib/i18n';
import type { ClearanceStatus, PaymentStatus } from '@/types/app';

const clearance: Record<
    ClearanceStatus,
    { tone: Tone; icon: LucideIcon; label: string }
> = {
    cleared: { tone: 'good', icon: CheckCircle2, label: t('Received') },
    pending: { tone: 'warning', icon: Hourglass, label: t('Waiting to clear') },
    bounced: { tone: 'critical', icon: Ban, label: t('Bounced') },
};

/** Received / waiting to clear / bounced. */
export function ClearancePill({ status }: { status: ClearanceStatus }) {
    const s = clearance[status] ?? clearance.cleared;

    return (
        <Pill tone={s.tone} icon={s.icon}>
            {s.label}
        </Pill>
    );
}

export type BillStatus = PaymentStatus | 'overdue';

const bill: Record<
    BillStatus,
    { tone: Tone; icon: LucideIcon; label: string }
> = {
    paid: { tone: 'good', icon: CheckCircle2, label: t('Paid') },
    partial: { tone: 'warning', icon: CircleDashed, label: t('Part paid') },
    unpaid: { tone: 'muted', icon: XCircle, label: t('Not paid') },
    overdue: { tone: 'critical', icon: AlertTriangle, label: t('Overdue') },
};

/** Paid / part paid / not paid, and overdue when not paid for too long. */
export function BillStatusPill({
    status,
    overdue = false,
}: {
    status: PaymentStatus | null;
    overdue?: boolean;
}) {
    if (!status) {
        return null;
    }

    const s = bill[status];

    return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
            <Pill tone={s.tone} icon={s.icon}>
                {s.label}
            </Pill>
            {overdue && status !== 'paid' && (
                <Pill tone={bill.overdue.tone} icon={bill.overdue.icon}>
                    {bill.overdue.label}
                </Pill>
            )}
        </span>
    );
}
