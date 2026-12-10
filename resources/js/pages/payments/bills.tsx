import { Link, router } from '@inertiajs/react';
import {
    CalendarDays,
    CheckCircle2,
    FileText,
    PackageCheck,
    Search,
    Wallet,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { EmptyState, Page } from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { Panel } from '@/components/dashboard/panel';
import { daysAgoLabel, formatDate } from '@/components/payments/format';
import {
    FilterChips,
    Pager,
    SearchBox,
} from '@/components/payments/list-tools';
import { PaymentDialog } from '@/components/payments/payment-dialog';
import type { PaymentTarget } from '@/components/payments/payment-dialog';
import { PaymentsNav } from '@/components/payments/payments-nav';
import { BillStatusPill } from '@/components/payments/status';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { show as customerShow } from '@/routes/customers';
import { bills as billsRoute, index as paymentsIndex } from '@/routes/payments';
import type { Option, Paginated, PaymentStatus } from '@/types/app';

type BillFilter = 'open' | 'overdue' | 'paid' | 'all';

type Filters = {
    status: BillFilter;
    q: string;
    from: string | null;
    to: string | null;
};

type Bill = {
    id: number;
    number: string;
    delivery_date: string;
    days_ago: number;
    total_amount: number;
    paid_amount: number;
    outstanding: number;
    payment_status: PaymentStatus | null;
    overdue: boolean;
    last_paid_on: string | null;
    customer: {
        id: number;
        name: string;
        phone: string;
        phone_display: string;
        area: string | null;
        /** Everything the customer owes (negative = advance). */
        balance: number;
    };
};

type Count = {
    count: number;
    billed: number;
    paid: number;
    outstanding: number;
};

type Props = {
    filters: Filters;
    today: string;
    counts: Record<BillFilter, Count>;
    overdueDays: number;
    bills: Paginated<Bill>;
    methods: Option[];
};

/** Address of this page with some filters changed (always back to page 1). */
function billsUrl(filters: Filters, change: Partial<Filters>): string {
    const next = { ...filters, ...change };
    const query: Record<string, string> = {};

    if (next.status !== 'open') {
        query.status = next.status;
    }

    if (next.q) {
        query.q = next.q;
    }

    if (next.from) {
        query.from = next.from;
    }

    if (next.to) {
        query.to = next.to;
    }

    return billsRoute.url({ query });
}

/**
 * Every delivery that was billed, with how much is paid and what is still
 * owed. Unpaid bills can be paid from here.
 */
export default function Bills({
    filters,
    today,
    counts,
    overdueDays,
    bills,
    methods,
}: Props) {
    const [paying, setPaying] = useState<PaymentTarget | null>(null);
    const current = counts[filters.status];
    const hasDates = filters.from !== null || filters.to !== null;

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Payments')}
            description={t(
                'Every delivery with its bill: what was paid and what is still owed.',
            )}
        >
            <PaymentsNav />

            {/* What the chosen list adds up to */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Figure label={t('Bills')} value={String(current.count)} />
                <Figure
                    label={t('Billed')}
                    value={formatRupees(current.billed)}
                />
                <Figure
                    label={t('Paid')}
                    value={formatRupees(current.paid)}
                    tone="good"
                />
                <Figure
                    label={t('Still owed')}
                    value={formatRupees(current.outstanding)}
                    tone={current.outstanding > 0 ? 'critical' : undefined}
                />
            </div>

            <Panel>
                <div className="flex flex-col gap-4 p-4 sm:p-6">
                    <FilterChips<BillFilter>
                        label={t('Which bills')}
                        value={filters.status}
                        href={(status) => billsUrl(filters, { status })}
                        options={[
                            {
                                value: 'open',
                                label: t('Not fully paid'),
                                count: counts.open.count,
                                tone: 'bg-status-warning',
                            },
                            {
                                value: 'overdue',
                                label: t('Overdue (over :days days)', {
                                    days: overdueDays,
                                }),
                                count: counts.overdue.count,
                                tone: 'bg-status-critical',
                            },
                            {
                                value: 'paid',
                                label: t('Paid'),
                                count: counts.paid.count,
                                tone: 'bg-status-good',
                            },
                            {
                                value: 'all',
                                label: t('All bills'),
                                count: counts.all.count,
                            },
                        ]}
                    />

                    <div className="flex flex-wrap items-end gap-3">
                        <SearchBox
                            key={filters.q}
                            value={filters.q}
                            url={(q) => billsUrl(filters, { q })}
                            placeholder={t(
                                'Search: customer, area, phone or bill number',
                            )}
                            className="flex-1 basis-72"
                        />
                        <DateBox
                            label={t('Delivered from')}
                            value={filters.from}
                            max={filters.to ?? today}
                            onChange={(from) =>
                                router.get(
                                    billsUrl(filters, { from }),
                                    {},
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                    },
                                )
                            }
                        />
                        <DateBox
                            label={t('To')}
                            value={filters.to}
                            min={filters.from ?? undefined}
                            max={today}
                            onChange={(to) =>
                                router.get(
                                    billsUrl(filters, { to }),
                                    {},
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                    },
                                )
                            }
                        />
                        {hasDates && (
                            <Button
                                variant="ghost"
                                asChild
                                className="h-11 rounded-xl"
                            >
                                <Link
                                    href={billsUrl(filters, {
                                        from: null,
                                        to: null,
                                    })}
                                    preserveScroll
                                >
                                    <X />
                                    {t('All dates')}
                                </Link>
                            </Button>
                        )}
                    </div>
                </div>

                {bills.data.length === 0 ? (
                    <EmptyState
                        icon={
                            filters.q || hasDates
                                ? Search
                                : filters.status === 'paid'
                                  ? FileText
                                  : CheckCircle2
                        }
                        title={
                            filters.q || hasDates
                                ? t('No bill matches')
                                : filters.status === 'open' ||
                                    filters.status === 'overdue'
                                  ? t('Every bill is paid')
                                  : t('No bills yet')
                        }
                        description={
                            filters.q || hasDates
                                ? t('Try another search or other dates.')
                                : t(
                                      'A bill is made when an order is delivered.',
                                  )
                        }
                        className="mx-4 mb-6 sm:mx-6"
                    />
                ) : (
                    <>
                        {/* Wide screens: a table */}
                        <div className="hidden overflow-x-auto border-t lg:block">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/50 text-xs font-semibold text-muted-foreground">
                                    <tr>
                                        <th className="px-6 py-3 text-start">
                                            {t('Bill')}
                                        </th>
                                        <th className="px-3 py-3 text-start">
                                            {t('Customer')}
                                        </th>
                                        <th className="px-3 py-3 text-end">
                                            {t('Bill amount')}
                                        </th>
                                        <th className="px-3 py-3 text-end">
                                            {t('Paid')}
                                        </th>
                                        <th className="px-3 py-3 text-end">
                                            {t('Still owed')}
                                        </th>
                                        <th className="px-3 py-3 text-start">
                                            {t('Status')}
                                        </th>
                                        <th className="px-6 py-3 text-end">
                                            <span className="sr-only">
                                                {t('Actions')}
                                            </span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {bills.data.map((bill) => (
                                        <tr
                                            key={bill.id}
                                            className={cn(
                                                'align-middle',
                                                bill.overdue &&
                                                    'bg-status-critical/[0.03]',
                                            )}
                                        >
                                            <td className="px-6 py-3">
                                                <p className="font-bold">
                                                    {formatDate(
                                                        bill.delivery_date,
                                                    )}
                                                </p>
                                                <p className="text-xs text-muted-foreground tabular-nums">
                                                    {bill.number} ·{' '}
                                                    {daysAgoLabel(
                                                        bill.days_ago,
                                                    )}
                                                </p>
                                            </td>
                                            <td className="max-w-64 px-3 py-3">
                                                <Link
                                                    href={customerShow(
                                                        bill.customer.id,
                                                    )}
                                                    className="block truncate font-semibold hover:underline"
                                                >
                                                    {bill.customer.name}
                                                </Link>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    <bdi dir="ltr">
                                                        {
                                                            bill.customer
                                                                .phone_display
                                                        }
                                                    </bdi>
                                                    {bill.customer.area &&
                                                        ` · ${bill.customer.area}`}
                                                </p>
                                            </td>
                                            <td className="px-3 py-3 text-end font-semibold tabular-nums">
                                                {formatRupees(
                                                    bill.total_amount,
                                                )}
                                            </td>
                                            <td className="px-3 py-3 text-end tabular-nums">
                                                <span className="text-status-good-text">
                                                    {formatRupees(
                                                        bill.paid_amount,
                                                    )}
                                                </span>
                                                {bill.last_paid_on && (
                                                    <span className="block text-xs text-muted-foreground">
                                                        {t('last :date', {
                                                            date: formatDate(
                                                                bill.last_paid_on,
                                                            ),
                                                        })}
                                                    </span>
                                                )}
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-3 py-3 text-end font-bold tabular-nums',
                                                    bill.outstanding > 0
                                                        ? 'text-status-critical-text'
                                                        : 'text-muted-foreground',
                                                )}
                                            >
                                                {formatRupees(bill.outstanding)}
                                            </td>
                                            <td className="px-3 py-3">
                                                <BillStatusPill
                                                    status={bill.payment_status}
                                                    overdue={bill.overdue}
                                                />
                                            </td>
                                            <td className="px-6 py-3 text-end">
                                                <BillActions
                                                    bill={bill}
                                                    onPay={() =>
                                                        setPaying(
                                                            targetFor(bill),
                                                        )
                                                    }
                                                />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Phones and tablets: cards */}
                        <ul className="divide-y border-t lg:hidden">
                            {bills.data.map((bill) => (
                                <li
                                    key={bill.id}
                                    className={cn(
                                        'px-4 py-4 sm:px-6',
                                        bill.overdue &&
                                            'bg-status-critical/[0.03]',
                                    )}
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <Link
                                                href={customerShow(
                                                    bill.customer.id,
                                                )}
                                                className="block truncate text-base font-bold hover:underline"
                                            >
                                                {bill.customer.name}
                                            </Link>
                                            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">
                                                <PackageCheck
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                {formatDate(bill.delivery_date)}{' '}
                                                · {bill.number} ·{' '}
                                                {daysAgoLabel(bill.days_ago)}
                                            </p>
                                        </div>
                                        <BillStatusPill
                                            status={bill.payment_status}
                                            overdue={bill.overdue}
                                        />
                                    </div>
                                    <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-muted/50 px-3 py-2.5 text-sm">
                                        <div>
                                            <dt className="text-xs text-muted-foreground">
                                                {t('Bill')}
                                            </dt>
                                            <dd className="font-semibold tabular-nums">
                                                {formatRupees(
                                                    bill.total_amount,
                                                )}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-muted-foreground">
                                                {t('Paid')}
                                            </dt>
                                            <dd className="font-semibold text-status-good-text tabular-nums">
                                                {formatRupees(bill.paid_amount)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-muted-foreground">
                                                {t('Still owed')}
                                            </dt>
                                            <dd
                                                className={cn(
                                                    'font-bold tabular-nums',
                                                    bill.outstanding > 0 &&
                                                        'text-status-critical-text',
                                                )}
                                            >
                                                {formatRupees(bill.outstanding)}
                                            </dd>
                                        </div>
                                    </dl>
                                    <div className="mt-3 flex items-center justify-end gap-2">
                                        <BillActions
                                            bill={bill}
                                            onPay={() =>
                                                setPaying(targetFor(bill))
                                            }
                                        />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}

                <Pager page={bills} noun={t('bills')} />
            </Panel>

            <PaymentDialog
                target={paying}
                onClose={() => setPaying(null)}
                today={today}
                methods={methods}
            />
        </Page>
    );
}

function targetFor(bill: Bill): PaymentTarget {
    return {
        customer: {
            id: bill.customer.id,
            name: bill.customer.name,
            balance: bill.customer.balance,
        },
        order: {
            id: bill.id,
            number: bill.number,
            delivery_date: bill.delivery_date,
            outstanding: bill.outstanding,
        },
    };
}

function BillActions({ bill, onPay }: { bill: Bill; onPay: () => void }) {
    return (
        <div className="inline-flex items-center gap-2">
            <ContactLinks
                phone={bill.customer.phone}
                name={bill.customer.name}
                className="[&_a]:h-9 [&_a]:w-9"
            />
            {bill.outstanding > 0 ? (
                <Button
                    onClick={onPay}
                    className="h-9 rounded-lg px-4 font-bold"
                >
                    <Wallet />
                    {t('Pay')}
                </Button>
            ) : (
                <span className="inline-flex h-9 items-center gap-1 px-2 text-sm font-semibold text-status-good-text">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    {t('Done')}
                </span>
            )}
        </div>
    );
}

function Figure({
    label,
    value,
    tone,
}: {
    label: string;
    value: string;
    tone?: 'good' | 'critical';
}) {
    return (
        <div className="rounded-2xl border bg-card px-4 py-3 shadow-card">
            <p className="text-xs font-semibold text-muted-foreground">
                {label}
            </p>
            <p
                className={cn(
                    'mt-0.5 text-xl font-bold tabular-nums',
                    tone === 'good' && 'text-status-good-text',
                    tone === 'critical' && 'text-status-critical-text',
                )}
            >
                {value}
            </p>
        </div>
    );
}

function DateBox({
    label,
    value,
    min,
    max,
    onChange,
}: {
    label: string;
    value: string | null;
    min?: string;
    max?: string;
    onChange: (value: string | null) => void;
}) {
    return (
        <label className="grid min-w-0 basis-40 gap-1 text-xs font-semibold text-muted-foreground">
            <span className="flex items-center gap-1">
                <CalendarDays className="size-3.5" aria-hidden="true" />
                {label}
            </span>
            <Input
                type="date"
                value={value ?? ''}
                min={min}
                max={max}
                onChange={(e) => onChange(e.target.value || null)}
                className="h-11 rounded-xl text-foreground"
            />
        </label>
    );
}

Bills.layout = {
    breadcrumbs: [
        { title: t('Payments'), href: paymentsIndex() },
        { title: t('Bills'), href: billsRoute() },
    ],
};
