import { router, usePage } from '@inertiajs/react';
import {
    Ban,
    CheckCircle2,
    FileSpreadsheet,
    Hourglass,
    Search,
    Wallet,
} from 'lucide-react';
import { EmptyState, Page } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import {
    FilterChips,
    Pager,
    SearchBox,
} from '@/components/payments/list-tools';
import { PaymentHistory } from '@/components/payments/payment-history';
import { PaymentsNav } from '@/components/payments/payments-nav';
import { RangeFilter } from '@/components/reports/range-filter';
import { rangeLabel } from '@/components/reports/types';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
    exportMethod,
    history as historyRoute,
    index as paymentsIndex,
} from '@/routes/payments';
import type { ClearanceStatus, Option, Paginated, Payment } from '@/types/app';

type Filters = {
    from: string;
    to: string;
    status: ClearanceStatus | 'all';
    method: string;
    source: 'all' | 'delivery' | 'collection';
    q: string;
};

type Total = { amount: number; count: number };

type Props = {
    filters: Filters;
    today: string;
    /** One page of receipts; each receipt can have several rows. */
    payments: Paginated<Payment>;
    summary: {
        cleared: Total;
        pending: Total;
        bounced: Total;
        by_method: { value: string; label: string; amount: number }[];
    };
    methods: Option[];
};

/** The query for these filters, leaving out what is already the default. */
function query(filters: Filters): Record<string, string> {
    const q: Record<string, string> = { from: filters.from, to: filters.to };

    (['status', 'method', 'source'] as const).forEach((key) => {
        if (filters[key] !== 'all') {
            q[key] = filters[key];
        }
    });

    if (filters.q) {
        q.q = filters.q;
    }

    return q;
}

function historyUrl(filters: Filters, change: Partial<Filters>): string {
    return historyRoute.url({ query: query({ ...filters, ...change }) });
}

/**
 * Every payment received between two dates: cash, bank, mobile money and
 * cheques, with whether the money has arrived.
 */
export default function PaymentsReceived({
    filters,
    today,
    payments,
    summary,
    methods,
}: Props) {
    const { can } = usePage().props.auth;
    const counted = summary.cleared.amount + summary.pending.amount;
    const visit = (change: Partial<Filters>) =>
        router.get(
            historyUrl(filters, change),
            {},
            { preserveState: true, preserveScroll: true },
        );

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Payments')}
            description={t(
                'Every payment received, with its status. Cheques stay “Waiting to clear” until you mark them.',
            )}
            actions={
                <Button
                    variant="outline"
                    asChild
                    className="h-11 rounded-xl bg-card font-semibold"
                >
                    <a
                        href={exportMethod.url({ query: query(filters) })}
                        download
                    >
                        <FileSpreadsheet />
                        {t('Download Excel (CSV)')}
                    </a>
                </Button>
            }
        >
            <PaymentsNav badges={{ history: summary.pending.count }} />

            <RangeFilter
                from={filters.from}
                to={filters.to}
                today={today}
                url={(range) => historyUrl(filters, range)}
            />

            {/* Totals for the dates */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatusTotal
                    icon={CheckCircle2}
                    label={t('Received')}
                    total={summary.cleared}
                    tone="good"
                />
                <StatusTotal
                    icon={Hourglass}
                    label={t('Waiting to clear')}
                    total={summary.pending}
                    tone="warning"
                />
                <StatusTotal
                    icon={Ban}
                    label={t('Bounced (not counted)')}
                    total={summary.bounced}
                    tone="critical"
                />
            </div>

            {counted > 0 && (
                <Panel>
                    <PanelHeader
                        title={t('How the money came in')}
                        description={t(':amount counted for :range', {
                            amount: formatRupees(counted),
                            range: rangeLabel(filters.from, filters.to),
                        })}
                    />
                    <dl className="grid grid-cols-2 gap-3 p-5 sm:p-6 lg:grid-cols-4">
                        {summary.by_method.map((m) => (
                            <div key={m.value} className="grid gap-1.5">
                                <dt className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                                    {t(m.label)}
                                    <span className="tabular-nums">
                                        {Math.round((m.amount / counted) * 100)}
                                        %
                                    </span>
                                </dt>
                                <dd className="text-lg font-bold tabular-nums">
                                    {formatRupees(m.amount)}
                                </dd>
                                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                    <div
                                        className="h-full rounded-full bg-brand-orange"
                                        style={{
                                            width: `${(m.amount / counted) * 100}%`,
                                        }}
                                    />
                                </div>
                            </div>
                        ))}
                    </dl>
                </Panel>
            )}

            <Panel>
                <div className="flex flex-col gap-4 p-4 sm:p-6">
                    <FilterChips<Filters['status']>
                        label={t('Status')}
                        value={filters.status}
                        href={(status) => historyUrl(filters, { status })}
                        options={[
                            { value: 'all', label: t('All') },
                            {
                                value: 'cleared',
                                label: t('Received'),
                                count: summary.cleared.count,
                                tone: 'bg-status-good',
                            },
                            {
                                value: 'pending',
                                label: t('Waiting to clear'),
                                count: summary.pending.count,
                                tone: 'bg-status-warning',
                            },
                            {
                                value: 'bounced',
                                label: t('Bounced'),
                                count: summary.bounced.count,
                                tone: 'bg-status-critical',
                            },
                        ]}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                        <SearchBox
                            key={filters.q}
                            value={filters.q}
                            url={(q) => historyUrl(filters, { q })}
                            placeholder={t(
                                'Search: customer, phone, receipt or cheque number',
                            )}
                            className="flex-1 basis-72"
                        />
                        <Select
                            value={filters.method}
                            onValueChange={(method) => visit({ method })}
                        >
                            <SelectTrigger
                                className="h-11 w-full rounded-xl sm:w-48"
                                aria-label={t('Paid by')}
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    {t('Any method')}
                                </SelectItem>
                                {methods.map((m) => (
                                    <SelectItem key={m.value} value={m.value}>
                                        {t(m.label)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Select
                            value={filters.source}
                            onValueChange={(source) =>
                                visit({ source: source as Filters['source'] })
                            }
                        >
                            <SelectTrigger
                                className="h-11 w-full rounded-xl sm:w-48"
                                aria-label={t('Taken by')}
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    {t('Cashier and drivers')}
                                </SelectItem>
                                <SelectItem value="collection">
                                    {t('Cashier')}
                                </SelectItem>
                                <SelectItem value="delivery">
                                    {t('Driver at delivery')}
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {payments.data.length === 0 ? (
                    <EmptyState
                        icon={filters.q ? Search : Wallet}
                        title={t('No payments found')}
                        description={t(
                            'Try other dates, or choose “All” above.',
                        )}
                        className="mx-4 mb-6 sm:mx-6"
                    />
                ) : (
                    <div className="border-t">
                        <PaymentHistory
                            payments={payments.data}
                            showCustomer
                            showDate
                            canRemove={can.admin}
                        />
                    </div>
                )}

                <Pager page={payments} noun={t('receipts')} />
            </Panel>
        </Page>
    );
}

function StatusTotal({
    icon: Icon,
    label,
    total,
    tone,
}: {
    icon: typeof CheckCircle2;
    label: string;
    total: Total;
    tone: 'good' | 'warning' | 'critical';
}) {
    return (
        <div className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-card">
            <span
                className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                    tone === 'good' &&
                        'bg-status-good/12 text-status-good-text',
                    tone === 'warning' &&
                        'bg-status-warning/20 text-status-warning-text',
                    tone === 'critical' &&
                        'bg-status-critical/12 text-status-critical-text',
                )}
            >
                <Icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground">
                    {label}
                </p>
                <p className="text-xl leading-tight font-bold tabular-nums">
                    {formatRupees(total.amount)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                    {total.count === 1
                        ? t('1 receipt')
                        : t(':count receipts', { count: total.count })}
                </p>
            </div>
        </div>
    );
}

PaymentsReceived.layout = {
    breadcrumbs: [
        { title: t('Payments'), href: paymentsIndex() },
        { title: t('Received'), href: historyRoute() },
    ],
};
