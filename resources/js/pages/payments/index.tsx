import { Link, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    History,
    Hourglass,
    PackageCheck,
    Search,
    Users,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { DateNav, EmptyState, Page, Pill } from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { BalanceLabel } from '@/components/customers/customer-marks';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { StatCard } from '@/components/dashboard/stat-card';
import { CustomerPickerDialog } from '@/components/payments/customer-picker';
import type { CustomerOption } from '@/components/payments/customer-picker';
import { daysAgoLabel, formatDate } from '@/components/payments/format';
import { PaymentDialog } from '@/components/payments/payment-dialog';
import type { PaymentTarget } from '@/components/payments/payment-dialog';
import { PaymentHistory } from '@/components/payments/payment-history';
import { PaymentsNav } from '@/components/payments/payments-nav';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayLong, formatDayShort, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { index as customersIndex, show } from '@/routes/customers';
import { cn } from '@/lib/utils';
import {
    bills as billsRoute,
    history as historyRoute,
    index as paymentsIndex,
} from '@/routes/payments';
import type { Customer, DateNavProps, Option, Payment } from '@/types/app';

/** A delivery that is not fully paid. */
type UnpaidDelivery = {
    id: number;
    number: string;
    delivery_date: string;
    days_ago: number;
    total_amount: number;
    paid_amount: number;
    outstanding: number;
};

/** One customer who owes money, with what it is owed for. */
type OwingCustomer = {
    customer: Customer;
    /** Old balance (from before the system) that is still not paid. */
    opening_outstanding: number;
    /** Oldest first. */
    deliveries: UnpaidDelivery[];
};

type AgingKey = '0-7' | '8-30' | '31-60' | '60+' | 'opening';

type Props = DateNavProps & {
    /** Biggest balance first. */
    outstanding: OwingCustomer[];
    /** Money received on the selected day, newest first (bounced ones too). */
    collections: Payment[];
    /** Cheques and transfers not in the account yet, oldest first. */
    pending: Payment[];
    /** How long money has been owed. */
    aging: { key: AgingKey; amount: number; count: number }[];
    summary: {
        outstanding: number;
        customers_owing: number;
        collected: number;
        collected_by_cashier: number;
        collected_at_delivery: number;
        collected_month: number;
        pending_amount: number;
        pending_count: number;
        overdue_amount: number;
    };
    overdueDays: number;
    methods: Option[];
    /** Loaded when "Receive payment" is first pressed. */
    customerOptions?: CustomerOption[];
};

export default function Payments({
    outstanding,
    collections,
    pending,
    aging,
    summary,
    overdueDays,
    methods,
    customerOptions,
    ...nav
}: Props) {
    const { can } = usePage().props.auth;
    const [query, setQuery] = useState('');
    const [paying, setPaying] = useState<PaymentTarget | null>(null);
    const [picking, setPicking] = useState(false);

    const isToday = nav.date === nav.today;
    const day = isToday
        ? t('today')
        : t('on :date', { date: formatDayShort(nav.date) });

    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');

    const visible = outstanding.filter(({ customer: c }) => {
        if (q === '') {
            return true;
        }

        return (
            c.name.toLowerCase().includes(q) ||
            (c.area ?? '').toLowerCase().includes(q) ||
            (digits.length >= 3 &&
                (c.phone.includes(digits) ||
                    c.phone.includes(digits.replace(/^0/, ''))))
        );
    });

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Payments')}
            description={t(
                'Who owes money, every bill and every payment. When a customer pays, press “Receive payment”.',
            )}
            actions={
                <Button
                    onClick={() => setPicking(true)}
                    className="h-12 rounded-xl px-5 text-base font-bold"
                >
                    <Wallet />
                    {t('Receive payment')}
                </Button>
            }
        >
            <PaymentsNav badges={{ history: summary.pending_count }} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    featured
                    label={t('Owed to us')}
                    value={formatRupees(summary.outstanding)}
                    icon={Wallet}
                    footnote={
                        summary.customers_owing > 0
                            ? summary.customers_owing === 1
                                ? t('1 customer owes money')
                                : t(':count customers owe money', {
                                      count: summary.customers_owing,
                                  })
                            : t('Nobody owes money')
                    }
                />
                <StatCard
                    label={t('Overdue')}
                    value={formatRupees(summary.overdue_amount)}
                    icon={AlertTriangle}
                    footnote={t('Deliveries not paid after :days days', {
                        days: overdueDays,
                    })}
                />
                <StatCard
                    label={t('Received :day', { day })}
                    value={formatRupees(summary.collected)}
                    icon={CheckCircle2}
                    footnote={t('Cashier :cashier · Drivers :drivers', {
                        cashier: formatRupees(summary.collected_by_cashier),
                        drivers: formatRupees(summary.collected_at_delivery),
                    })}
                />
                <StatCard
                    label={t('Waiting to clear')}
                    value={formatRupees(summary.pending_amount)}
                    icon={Hourglass}
                    footnote={
                        summary.pending_count > 0
                            ? summary.pending_count === 1
                                ? t(
                                      '1 cheque / transfer not in the account yet',
                                  )
                                : t(
                                      ':count cheques / transfers not in the account yet',
                                      { count: summary.pending_count },
                                  )
                            : t('This month :amount received', {
                                  amount: formatRupees(summary.collected_month),
                              })
                    }
                />
            </div>

            {summary.outstanding > 0 && (
                <AgingPanel aging={aging} overdueDays={overdueDays} />
            )}

            {pending.length > 0 && (
                <Panel className="border-status-warning/40">
                    <PanelHeader
                        title={t('Waiting to clear')}
                        description={t(
                            'Cheques and transfers counted as paid but not in the account yet. Mark each one when you know.',
                        )}
                        action={
                            <Button
                                variant="ghost"
                                asChild
                                className="h-9 rounded-lg font-semibold"
                            >
                                <Link
                                    href={historyRoute.url({
                                        query: {
                                            status: 'pending',
                                            from: '2000-01-01',
                                        },
                                    })}
                                >
                                    {t('See all')}
                                </Link>
                            </Button>
                        }
                    />
                    <div className="mt-4 border-t">
                        <PaymentHistory
                            payments={pending}
                            showCustomer
                            showDate
                        />
                    </div>
                </Panel>
            )}

            {/* 1. Who owes money */}
            <Panel>
                <PanelHeader
                    title={t('Who owes money')}
                    description={t('The biggest amount is at the top.')}
                />
                {outstanding.length > 0 && (
                    <div className="relative mx-4 mt-4 sm:mx-6">
                        <Search
                            className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <Input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t('Find a customer: name or phone')}
                            className="h-12 rounded-xl ps-11 text-base md:text-base"
                            aria-label={t('Find a customer who owes money')}
                        />
                    </div>
                )}

                {outstanding.length === 0 ? (
                    <EmptyState
                        icon={CheckCircle2}
                        title={t('Nobody owes money')}
                        description={t(
                            'When a delivery is not fully paid, the customer will show here.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : visible.length === 0 ? (
                    <EmptyState
                        icon={Search}
                        title={t('No customer found')}
                        description={t(
                            'Only customers who owe money are listed here. For anyone else, open the customer and press “Receive payment”.',
                        )}
                        action={
                            <Button
                                variant="outline"
                                asChild
                                className="h-11 rounded-xl font-semibold"
                            >
                                <Link href={customersIndex()}>
                                    <Users />
                                    {t('See all customers')}
                                </Link>
                            </Button>
                        }
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <ul className="mt-4 divide-y border-t">
                        {visible.map((row) => (
                            <OwingRow
                                key={row.customer.id}
                                row={row}
                                onPay={(order) =>
                                    setPaying({
                                        customer: {
                                            id: row.customer.id,
                                            name: row.customer.name,
                                            balance: row.customer.balance,
                                        },
                                        order,
                                    })
                                }
                            />
                        ))}
                    </ul>
                )}
            </Panel>

            {/* 2. Money received on one day */}
            <DateNav
                {...nav}
                href={(date) => paymentsIndex.url({ query: { date } })}
                allowFuture={false}
                todayLabel={t('Money received today')}
                otherLabel={t('Money received on this day')}
            />

            <Panel>
                <PanelHeader
                    title={
                        isToday
                            ? t('Collected today')
                            : t('Collected on :date', {
                                  date: formatDayLong(nav.date),
                              })
                    }
                    description={
                        collections.length > 0
                            ? t(':collected in total', {
                                  collected: formatRupees(summary.collected),
                              })
                            : undefined
                    }
                />
                {collections.length === 0 ? (
                    <EmptyState
                        icon={Wallet}
                        title={t('No money received on this day')}
                        description={
                            isToday
                                ? t('Payments you save today will show here.')
                                : undefined
                        }
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <div className="mt-4 border-t">
                        <PaymentHistory
                            payments={collections}
                            showCustomer
                            canRemove={can.admin}
                        />
                    </div>
                )}
            </Panel>

            <CustomerPickerDialog
                open={picking}
                onOpenChange={setPicking}
                customers={customerOptions}
                onPick={(customer) => {
                    setPicking(false);
                    setPaying({ customer });
                }}
            />

            <PaymentDialog
                target={paying}
                onClose={() => setPaying(null)}
                today={nav.today}
                methods={methods}
            />
        </Page>
    );
}

const agingInfo: Record<AgingKey, { label: string; bar: string; dot: string }> =
    {
        '0-7': {
            label: t('0–7 days'),
            bar: 'bg-status-good',
            dot: 'bg-status-good',
        },
        '8-30': {
            label: t('8–30 days'),
            bar: 'bg-status-warning',
            dot: 'bg-status-warning',
        },
        '31-60': {
            label: t('31–60 days'),
            bar: 'bg-brand-orange',
            dot: 'bg-brand-orange',
        },
        '60+': {
            label: t('Over 60 days'),
            bar: 'bg-status-critical',
            dot: 'bg-status-critical',
        },
        opening: {
            label: t('Old balance'),
            bar: 'bg-muted-foreground/50',
            dot: 'bg-muted-foreground/50',
        },
    };

/** How old the money owed is, as one bar split by age. */
function AgingPanel({
    aging,
    overdueDays,
}: {
    aging: Props['aging'];
    overdueDays: number;
}) {
    const total = aging.reduce((sum, a) => sum + a.amount, 0);

    if (total <= 0) {
        return null;
    }

    return (
        <Panel>
            <PanelHeader
                title={t('How old is the money owed?')}
                description={t(
                    'Counted from the delivery date. After :days days a delivery is overdue.',
                    { days: overdueDays },
                )}
                action={
                    <Button
                        variant="ghost"
                        asChild
                        className="h-9 rounded-lg font-semibold"
                    >
                        <Link
                            href={billsRoute.url({
                                query: { status: 'overdue' },
                            })}
                        >
                            {t('See overdue bills')}
                        </Link>
                    </Button>
                }
            />
            <div className="px-5 pt-4 pb-5 sm:px-6 sm:pb-6">
                <div
                    className="flex h-4 w-full overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={aging
                        .filter((a) => a.amount > 0)
                        .map(
                            (a) =>
                                `${agingInfo[a.key].label}: ${formatRupees(a.amount)}`,
                        )
                        .join(', ')}
                >
                    {aging
                        .filter((a) => a.amount > 0)
                        .map((a) => (
                            <span
                                key={a.key}
                                className={cn(
                                    'h-full border-e-2 border-card last:border-e-0',
                                    agingInfo[a.key].bar,
                                )}
                                style={{
                                    width: `${(a.amount / total) * 100}%`,
                                }}
                            />
                        ))}
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {aging.map((a) => (
                        <div
                            key={a.key}
                            className={cn(
                                'rounded-xl border px-3 py-2.5',
                                a.amount <= 0 && 'opacity-55',
                            )}
                        >
                            <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                <span
                                    className={cn(
                                        'size-2.5 rounded-full',
                                        agingInfo[a.key].dot,
                                    )}
                                    aria-hidden="true"
                                />
                                {agingInfo[a.key].label}
                            </dt>
                            <dd className="mt-1 text-base font-bold tabular-nums">
                                {formatRupees(a.amount)}
                            </dd>
                            <dd className="text-xs text-muted-foreground tabular-nums">
                                {a.key === 'opening'
                                    ? a.count === 1
                                        ? t('1 customer')
                                        : t(':count customers', {
                                              count: a.count,
                                          })
                                    : a.count === 1
                                      ? t('1 delivery')
                                      : t(':count deliveries', {
                                            count: a.count,
                                        })}
                                {total > 0 &&
                                    ` · ${Math.round((a.amount / total) * 100)}%`}
                            </dd>
                        </div>
                    ))}
                </dl>
            </div>
        </Panel>
    );
}

function OwingRow({
    row,
    onPay,
}: {
    row: OwingCustomer;
    /** Without a delivery the oldest deliveries are paid first. */
    onPay: (delivery?: UnpaidDelivery) => void;
}) {
    const { customer, deliveries, opening_outstanding } = row;

    return (
        <li className="px-4 py-5 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                        <Link
                            href={show(customer.id)}
                            className="truncate rounded hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            {customer.name}
                        </Link>
                        {customer.over_limit && (
                            <Pill tone="critical" icon={AlertTriangle}>
                                {t('Over limit')}
                            </Pill>
                        )}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                        <bdi dir="ltr">{customer.phone_display}</bdi>
                        {customer.area && ` · ${customer.area}`}
                    </p>
                </div>

                <BalanceLabel balance={customer.balance} className="text-2xl" />

                <div className="flex w-full items-center gap-2 sm:w-auto">
                    <ContactLinks phone={customer.phone} name={customer.name} />
                    <Button
                        onClick={() => onPay()}
                        className="h-12 flex-1 rounded-xl px-5 text-base font-bold sm:flex-none"
                    >
                        <Wallet />
                        {t('Receive payment')}
                    </Button>
                </div>
            </div>

            {/* What the money is owed for */}
            <ul className="mt-3 grid gap-2">
                {opening_outstanding > 0 && (
                    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-muted/50 px-3 py-2.5">
                        <p className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-sm font-semibold">
                            <History
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                            />
                            {t('Old balance')}
                        </p>
                        <Owed amount={opening_outstanding} />
                    </li>
                )}
                {deliveries.map((delivery) => (
                    <li
                        key={delivery.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-muted/50 px-3 py-2.5"
                    >
                        <div className="min-w-0 flex-1 basis-48">
                            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                                <PackageCheck
                                    className="size-4 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                />
                                {formatDate(delivery.delivery_date)}
                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                    {delivery.number}
                                </span>
                                <AgePill days={delivery.days_ago} />
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                                {t('Bill :total_amount · Paid :paid_amount', {
                                    total_amount: formatRupees(
                                        delivery.total_amount,
                                    ),
                                    paid_amount: formatRupees(
                                        delivery.paid_amount,
                                    ),
                                })}
                            </p>
                        </div>
                        <Owed amount={delivery.outstanding} />
                        <Button
                            variant="outline"
                            onClick={() => onPay(delivery)}
                            className="h-10 rounded-lg bg-card font-semibold"
                        >
                            <Wallet />
                            {t('Pay this delivery')}
                        </Button>
                    </li>
                ))}
            </ul>
        </li>
    );
}

function Owed({ amount }: { amount: number }) {
    return (
        <p className="font-bold tabular-nums">
            {formatRupees(amount)}{' '}
            <span className="text-xs font-medium text-muted-foreground">
                {t('still owed')}
            </span>
        </p>
    );
}

/** How long ago the delivery was; old ones stand out. */
function AgePill({ days }: { days: number }) {
    const label = daysAgoLabel(days);

    if (days >= 30) {
        return (
            <Pill tone="critical" icon={AlertTriangle}>
                {label}
            </Pill>
        );
    }

    if (days > 7) {
        return (
            <Pill tone="warning" icon={Clock}>
                {label}
            </Pill>
        );
    }

    return (
        <Pill tone="muted" icon={Clock}>
            {label}
        </Pill>
    );
}

Payments.layout = {
    breadcrumbs: [{ title: t('Payments'), href: paymentsIndex() }],
};
