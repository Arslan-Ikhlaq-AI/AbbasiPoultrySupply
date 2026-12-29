import { Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import { ArrowUpRight, FileText, LayoutGrid, ReceiptText } from 'lucide-react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
    bills as billsRoute,
    history as historyRoute,
    index as overviewRoute,
} from '@/routes/payments';
import { index as vendorPaymentsRoute } from '@/routes/vendor-payments';

type Tab = {
    component: string;
    href: string;
    label: string;
    icon: LucideIcon;
    badge?: number;
};

/**
 * The four parts of the payments section, as tabs under the page title.
 * Paying vendors is only shown to people who handle purchasing.
 */
export function PaymentsNav({
    badges = {},
}: {
    /** Small counts next to a tab, e.g. cheques waiting to clear. */
    badges?: Partial<Record<'overview' | 'bills' | 'history', number>>;
}) {
    const { component, props } = usePage();
    const { can } = props.auth;

    const tabs: Tab[] = [
        {
            component: 'payments/index',
            href: overviewRoute.url(),
            label: t('Receivables'),
            icon: LayoutGrid,
            badge: badges.overview,
        },
        {
            component: 'payments/bills',
            href: billsRoute.url(),
            label: t('Bills'),
            icon: FileText,
            badge: badges.bills,
        },
        {
            component: 'payments/history',
            href: historyRoute.url(),
            label: t('Received'),
            icon: ReceiptText,
            badge: badges.history,
        },
        ...(can.operations
            ? [
                  {
                      component: 'payments/vendors',
                      href: vendorPaymentsRoute.url(),
                      label: t('Pay vendors'),
                      icon: ArrowUpRight,
                  },
              ]
            : []),
    ];

    return (
        <nav
            aria-label={t('Payments')}
            className="-mx-1 overflow-x-auto px-1 pb-1 print:hidden"
        >
            <ul className="flex w-max min-w-full gap-1 rounded-2xl border bg-card p-1.5 shadow-card sm:w-auto">
                {tabs.map((tab) => {
                    const active = component === tab.component;
                    const Icon = tab.icon;

                    return (
                        <li key={tab.component} className="flex-1">
                            <Link
                                href={tab.href}
                                prefetch
                                aria-current={active ? 'page' : undefined}
                                className={cn(
                                    'flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                    active
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                                )}
                            >
                                <Icon className="size-4.5" aria-hidden="true" />
                                {tab.label}
                                {tab.badge !== undefined && tab.badge > 0 && (
                                    <span
                                        className={cn(
                                            'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] leading-none font-bold tabular-nums',
                                            active
                                                ? 'bg-white/20 text-white'
                                                : 'bg-status-warning/25 text-status-warning-text',
                                        )}
                                    >
                                        {tab.badge}
                                    </span>
                                )}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
