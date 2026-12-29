import type { LucideIcon } from 'lucide-react';
import { CheckCircle2, CircleDashed, CircleDot } from 'lucide-react';
import { Pill } from '@/components/app';
import type { Tone } from '@/components/app';
import { t } from '@/lib/i18n';
import type { ExpenseStatus } from '@/types/app';

export const EXPENSE_STATUS: Record<
    ExpenseStatus,
    { label: string; hint: string; tone: Tone; icon: LucideIcon }
> = {
    paid: {
        label: t('Fully paid'),
        hint: t('All of it is paid'),
        tone: 'good',
        icon: CheckCircle2,
    },
    partial: {
        label: t('Half paid'),
        hint: t('Some paid, the rest still payable'),
        tone: 'warning',
        icon: CircleDot,
    },
    unpaid: {
        label: t('Unpaid'),
        hint: t('Nothing paid yet'),
        tone: 'critical',
        icon: CircleDashed,
    },
};

/** The order the choices appear in on the form. */
export const EXPENSE_STATUSES: ExpenseStatus[] = ['paid', 'partial', 'unpaid'];

export function ExpenseStatusPill({ status }: { status: ExpenseStatus }) {
    const s = EXPENSE_STATUS[status];

    return (
        <Pill tone={s.tone} icon={s.icon}>
            {s.label}
        </Pill>
    );
}

/** "1 expense" or "3 expenses", from a singular and a plural text. */
export function countText(count: number, one: string, many: string): string {
    return count === 1 ? t(one) : t(many, { count });
}
