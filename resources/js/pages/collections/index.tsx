import { Link } from '@inertiajs/react';
import {
    CheckCheck,
    AlertTriangle,
    Bird,
    CheckCircle2,
    CircleDashed,
    HandCoins,
    History,
    Hourglass,
    Printer,
    Search,
    Truck,
    Users,
    XCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import PaymentController from '@/actions/App/Http/Controllers/PaymentController';
import {
    DateNav,
    EmptyState,
    Page,
    Pill,
    PostButton,
    TypeBadge,
} from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { BalanceLabel } from '@/components/customers/customer-marks';
import { Panel } from '@/components/dashboard/panel';
import { DeadBirdsDialog } from '@/components/orders/dead-birds-dialog';
import type { DeadBirdsTarget } from '@/components/orders/dead-birds-dialog';
import { daysAgoLabel, formatDate } from '@/components/payments/format';
import { PaymentDialog } from '@/components/payments/payment-dialog';
import type { PaymentTarget } from '@/components/payments/payment-dialog';
import { DayPdfs } from '@/components/reports/day-pdfs';
import { PRINT_CSS } from '@/components/reports/print-css';
import {
    Money,
    PrintHeading,
    Tiles,
} from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayLong, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatBaseQty, formatQty, formatTradeRate } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as collectionsIndex } from '@/routes/collections';
import { show as customerShow } from '@/routes/customers';
import { drivers as driverSettlement } from '@/routes/settlements';
import type { DateNavProps, OrderStatus, Option } from '@/types/app';

/* ------------------------------------------------------------------ */
/* What the server sends (App\Services\CollectionService::day)          */
/* ------------------------------------------------------------------ */

type OrderLine = {
    id: number;
    number: string;
    delivery_date: string;
    days_ago: number;
    total: number;
    paid: number;
    /** Taken by the driver at the door. */
    paid_driver: number;
    /** Collected later by the office. */
    paid_office: number;
    /** Money the customer already had with us before this delivery (advance, credit for dead birds). */
    paid_credit: number;
    /** Taken off the bill for birds found dead after the delivery ("total" is after it). */
    deducted: number;
    /** What the customer said about the dead birds. */
    dead_note: string | null;
    /** Cheques / transfers counted as paid but not in the account yet. */
    waiting: number;
    outstanding: number;
    payment_status: 'paid' | 'partial' | 'unpaid' | null;
    /** Only on the day's own deliveries. */
    status?: OrderStatus;
    driver?: string | null;
    items: {
        id: number;
        poultry_type: PoultryType;
        quantity: number;
        /** The kg this customer gets for a maund of broiler. */
        kg_per_maund: number;
        /** Found dead by the customer: as stored, and as they weighed it. */
        dead_quantity: number;
        dead_weight: number;
        /** Taken off for them, typed by hand; null = by the rate. */
        manual_dead_amount: number | null;
        rate: number | null;
        amount: number;
    }[];
};

type DayStatus = 'paid_to_driver' | 'closed' | 'partial' | 'unpaid';

type CustomerBlock = {
    customer: {
        id: number;
        name: string;
        phone: string;
        phone_display: string;
        area: string | null;
        address: string | null;
        over_limit: boolean;
    };
    /** Everything owed right now (negative = advance). */
    balance: number;
    opening_outstanding: number;
    /** Other deliveries not fully paid, oldest first. */
    earlier: OrderLine[];
    earlier_outstanding: number;
};

type DeliveredCustomer = CustomerBlock & {
    orders: OrderLine[];
    day: {
        total: number;
        paid_driver: number;
        paid_office: number;
        paid_credit: number;
        deducted: number;
        outstanding: number;
        status: DayStatus;
    };
};

type OwingCustomer = CustomerBlock & { last_delivery: string | null };

type DriverCash = {
    driver_id: number | null;
    name: string | null;
    received: number;
    cash: number;
    other: number;
    handed_over: number | null;
    difference: number | null;
};

type Props = DateNavProps & {
    yesterday: string;
    delivered: DeliveredCustomer[];
    others: OwingCustomer[];
    drivers: { rows: DriverCash[]; settled: boolean };
    totals: {
        customers: number;
        orders: number;
        sales: number;
        paid_driver: number;
        paid_office: number;
        paid_credit: number;
        /** Taken off the day's bills for dead birds. */
        deducted: number;
        day_outstanding: number;
        customers_closed: number;
        earlier_outstanding: number;
        others: number;
        others_outstanding: number;
        all_outstanding: number;
        collected_today: number;
        collected_today_receipts: number;
    };
    methods: Option[];
};

/**
 * The accountant's day: the deliveries of one day (yesterday by default),
 * customer by customer, with what was paid to the driver and what is still
 * due, then every other customer who still owes. "Collect" saves a payment;
 * a delivery paid in full is closed, a part paid one stays on the list.
 */
export default function Collections({
    yesterday,
    delivered,
    others,
    drivers,
    totals,
    methods,
    ...nav
}: Props) {
    const [paying, setPaying] = useState<PaymentTarget | null>(null);
    // The customer says some birds of a delivery were dead.
    const [deadBirds, setDeadBirds] = useState<DeadBirdsTarget | null>(null);
    const [query, setQuery] = useState('');

    const match = useMemo(() => {
        const q = query.trim().toLowerCase();
        const digits = q.replace(/\D/g, '');

        return (c: CustomerBlock) =>
            q === '' ||
            c.customer.name.toLowerCase().includes(q) ||
            (c.customer.area ?? '').toLowerCase().includes(q) ||
            (digits.length >= 3 && c.customer.phone.includes(digits));
    }, [query]);

    const shownDelivered = delivered.filter(match);
    const shownOthers = others.filter(match);
    const dayLabel =
        nav.date === yesterday
            ? t('Yesterday')
            : nav.date === nav.today
              ? t('Today')
              : formatDayLong(nav.date);

    const collect = (block: CustomerBlock, order?: OrderLine) =>
        setPaying({
            customer: {
                id: block.customer.id,
                name: block.customer.name,
                balance: block.balance,
            },
            order: order
                ? {
                      id: order.id,
                      number: order.number,
                      delivery_date: order.delivery_date,
                      outstanding: order.outstanding,
                  }
                : null,
        });

    const reportDead = (block: CustomerBlock, order: OrderLine) =>
        setDeadBirds({
            id: order.id,
            number: order.number,
            customer: block.customer.name,
            paid: order.paid,
            note: order.dead_note,
            items: order.items.map((item) => ({
                id: item.id,
                poultry_type: item.poultry_type,
                delivered_quantity: item.quantity,
                kg_per_maund: item.kg_per_maund,
                dead_quantity: item.dead_quantity,
                manual_dead_amount: item.manual_dead_amount,
                net_rate: item.rate,
            })),
        });

    return (
        <Page
            eyebrow={t('Accounts')}
            title={t('Daily collection')}
            description={t(
                'The deliveries of the day, customer by customer: what was paid to the driver, what is still due, and what is receivable from before. Below them, every other customer with a receivable.',
            )}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <DayPdfs date={nav.date} />
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl font-semibold"
                    >
                        <Printer />
                        {t('Print list')}
                    </Button>
                </div>
            }
        >
            <style>{PRINT_CSS}</style>
            <PrintHeading title={t('Daily collection')} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    todayLabel={t('Today')}
                    otherLabel={
                        nav.date === yesterday
                            ? t('Yesterday · deliveries to collect')
                            : t('Past day')
                    }
                    href={(date) => collectionsIndex.url({ query: { date } })}
                />
            </div>

            <Tiles
                items={[
                    {
                        label: t('Delivered :day', { day: dayLabel }),
                        value: formatRupees(totals.sales),
                        hint:
                            totals.deducted > 0
                                ? t('After :amount off for dead birds', {
                                      amount: formatRupees(totals.deducted),
                                  })
                                : totals.customers === 1
                                  ? t('1 customer · :orders deliveries', {
                                        orders: totals.orders,
                                    })
                                  : t(
                                        ':customers customers · :orders deliveries',
                                        {
                                            customers: totals.customers,
                                            orders: totals.orders,
                                        },
                                    ),
                    },
                    {
                        label: t('Paid to the driver'),
                        value: formatRupees(totals.paid_driver),
                        hint: t(
                            ':closed of :customers customers paid in full',
                            {
                                closed: totals.customers_closed,
                                customers: totals.customers,
                            },
                        ),
                        tone: 'good',
                    },
                    {
                        label: t('Still due for the day'),
                        value: formatRupees(totals.day_outstanding),
                        hint:
                            totals.paid_office > 0
                                ? t('You already collected :amount', {
                                      amount: formatRupees(totals.paid_office),
                                  })
                                : t('Not paid to the driver'),
                        tone: totals.day_outstanding > 0 ? 'critical' : 'good',
                    },
                    {
                        label: t('Total receivable now'),
                        value: formatRupees(totals.all_outstanding),
                        hint: t('Collected today :amount', {
                            amount: formatRupees(totals.collected_today),
                        }),
                        tone: 'brand',
                    },
                ]}
            />

            {drivers.rows.length > 0 && (
                <DriverCashStrip date={nav.date} drivers={drivers} />
            )}

            <div className="relative print:hidden">
                <Search
                    className="pointer-events-none absolute start-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                />
                <Input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('Find a customer by name, area or phone')}
                    aria-label={t('Find a customer')}
                    className="h-12 rounded-xl bg-card ps-10 text-base"
                />
            </div>

            <ListSection
                title={t('Delivered on :date', {
                    date: formatDayLong(nav.date),
                })}
                description={t(
                    'Customers with a receivable come first. Each shows what they got, what they paid the driver, and older deliveries still open.',
                )}
                count={shownDelivered.length}
            >
                {shownDelivered.length === 0 ? (
                    <EmptyState
                        icon={Truck}
                        title={
                            query
                                ? t('No customer matches your search')
                                : t('Nothing was delivered on this day')
                        }
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <ul className="divide-y">
                        {shownDelivered.map((block) => (
                            <CustomerCard
                                key={block.customer.id}
                                block={block}
                                onCollect={collect}
                                onDeadBirds={reportDead}
                            />
                        ))}
                    </ul>
                )}
            </ListSection>

            <ListSection
                title={t('Other receivables')}
                description={
                    totals.others > 0
                        ? t(
                              'No delivery on this day, but money is still receivable from before: :amount from :count customers.',
                              {
                                  amount: formatRupees(
                                      totals.others_outstanding,
                                  ),
                                  count: totals.others,
                              },
                          )
                        : t('No other receivables.')
                }
                count={shownOthers.length}
            >
                {shownOthers.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title={
                            query
                                ? t('No customer matches your search')
                                : t('No other receivables')
                        }
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <ul className="divide-y">
                        {shownOthers.map((block) => (
                            <CustomerCard
                                key={block.customer.id}
                                block={block}
                                onCollect={collect}
                                onDeadBirds={reportDead}
                            />
                        ))}
                    </ul>
                )}
            </ListSection>

            <DeadBirdsDialog
                order={deadBirds}
                onClose={() => setDeadBirds(null)}
                action={(id) => OrderController.dead.form(id)}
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

/* ------------------------------------------------------------------ */

function ListSection({
    title,
    description,
    count,
    children,
}: {
    title: string;
    description: string;
    count: number;
    children: ReactNode;
}) {
    return (
        <Panel className="overflow-hidden print:shadow-none">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 sm:px-6">
                <div className="min-w-0">
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                        {title}
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground tabular-nums">
                            {count}
                        </span>
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {description}
                    </p>
                </div>
            </header>
            {children}
        </Panel>
    );
}

/** Money the drivers took at the door, and whether it has been handed in. */
function DriverCashStrip({
    date,
    drivers,
}: {
    date: string;
    drivers: Props['drivers'];
}) {
    return (
        <Panel className="px-5 py-4 sm:px-6 print:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-base font-bold">
                    <HandCoins
                        className="size-5 text-brand-orange"
                        aria-hidden="true"
                    />
                    {t('Money with the drivers')}
                </h2>
                <Button
                    variant="ghost"
                    asChild
                    className="h-9 rounded-lg font-semibold print:hidden"
                >
                    <Link href={driverSettlement.url({ query: { date } })}>
                        {t('Driver settlement')}
                    </Link>
                </Button>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {drivers.rows.map((d) => (
                    <li
                        key={d.driver_id ?? 'office'}
                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-3"
                    >
                        <div className="min-w-0">
                            <p className="truncate font-semibold">
                                {d.name ?? t('Delivered from the office')}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {t('Took :total · cash :cash', {
                                    total: formatRupees(d.received),
                                    cash: formatRupees(d.cash),
                                })}
                            </p>
                        </div>
                        {d.handed_over === null ? (
                            <Pill tone="muted" icon={CircleDashed}>
                                {t('Not handed in yet')}
                            </Pill>
                        ) : d.difference !== null && d.difference < 0 ? (
                            <Pill tone="critical" icon={AlertTriangle}>
                                {t('Short :amount', {
                                    amount: formatRupees(-d.difference),
                                })}
                            </Pill>
                        ) : (
                            <Pill tone="good" icon={CheckCircle2}>
                                {t('Handed in :amount', {
                                    amount: formatRupees(d.handed_over),
                                })}
                            </Pill>
                        )}
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

const dayStatus: Record<
    DayStatus,
    { tone: 'good' | 'warning' | 'critical'; icon: typeof Truck; label: string }
> = {
    paid_to_driver: {
        tone: 'good',
        icon: Truck,
        label: t('Paid to driver'),
    },
    closed: { tone: 'good', icon: CheckCircle2, label: t('Paid in full') },
    partial: { tone: 'warning', icon: CircleDashed, label: t('Part paid') },
    unpaid: { tone: 'critical', icon: XCircle, label: t('Not paid') },
};

function lineStatus(line: OrderLine): DayStatus {
    if (line.outstanding <= 0) {
        return line.paid_office <= 0 && line.paid_driver > 0
            ? 'paid_to_driver'
            : 'closed';
    }

    return line.paid > 0 ? 'partial' : 'unpaid';
}

function StatusPill({ status }: { status: DayStatus }) {
    const s = dayStatus[status];

    return (
        <Pill tone={s.tone} icon={s.icon}>
            {s.label}
        </Pill>
    );
}

/** One customer: the day's deliveries (if any), older open ones, old balance. */
function CustomerCard({
    block,
    onCollect,
    onDeadBirds,
}: {
    block: DeliveredCustomer | OwingCustomer;
    onCollect: (block: CustomerBlock, order?: OrderLine) => void;
    onDeadBirds: (block: CustomerBlock, order: OrderLine) => void;
}) {
    const { customer, balance, earlier, opening_outstanding } = block;
    const day = 'day' in block ? block : null;
    const lastDelivery = 'last_delivery' in block ? block.last_delivery : null;
    const owes = balance > 0;

    return (
        <li
            className={cn(
                'px-4 py-5 sm:px-6 print:break-inside-avoid',
                !owes && 'bg-status-good/[0.03]',
            )}
        >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                        <Link
                            href={customerShow(customer.id)}
                            className="truncate rounded hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            {customer.name}
                        </Link>
                        {day && <StatusPill status={day.day.status} />}
                        {customer.over_limit && (
                            <Pill tone="critical" icon={AlertTriangle}>
                                {t('Over limit')}
                            </Pill>
                        )}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                        <bdi dir="ltr">{customer.phone_display}</bdi>
                        {customer.area && ` · ${customer.area}`}
                        {lastDelivery &&
                            ` · ${t('Last delivery :date', { date: formatDate(lastDelivery) })}`}
                    </p>
                </div>

                <div className="text-end">
                    <p className="text-xs font-semibold text-muted-foreground">
                        {t('Total receivable')}
                    </p>
                    <BalanceLabel balance={balance} className="text-2xl" />
                </div>

                <div className="flex w-full items-center gap-2 sm:w-auto print:hidden">
                    <ContactLinks phone={customer.phone} name={customer.name} />
                    {owes && (
                        <>
                            <PaidInFull
                                key={customer.id}
                                customerId={customer.id}
                                balance={balance}
                            />
                            <Button
                                variant="outline"
                                onClick={() => onCollect(block)}
                                className="h-12 flex-1 rounded-xl px-5 text-base font-bold sm:flex-none"
                            >
                                <HandCoins />
                                {t('Other amount')}
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {day && day.orders.length > 0 && (
                <OrderList
                    title={t('Delivered this day')}
                    lines={day.orders}
                    onCollect={(order) => onCollect(block, order)}
                    onDeadBirds={(order) => onDeadBirds(block, order)}
                    showItems
                />
            )}

            {(earlier.length > 0 || opening_outstanding > 0) && (
                <OrderList
                    title={
                        day
                            ? t('Receivable from before · :amount', {
                                  amount: formatRupees(
                                      block.earlier_outstanding +
                                          opening_outstanding,
                                  ),
                              })
                            : t('Unpaid deliveries')
                    }
                    lines={earlier}
                    opening={opening_outstanding}
                    onCollect={(order) => onCollect(block, order)}
                    onDeadBirds={(order) => onDeadBirds(block, order)}
                    muted={day !== null}
                />
            )}
        </li>
    );
}

function OrderList({
    title,
    lines,
    opening = 0,
    onCollect,
    onDeadBirds,
    showItems = false,
    muted = false,
}: {
    title: string;
    lines: OrderLine[];
    opening?: number;
    /** Without an order the payment goes to the old balance, then the oldest deliveries. */
    onCollect: (order?: OrderLine) => void;
    onDeadBirds: (order: OrderLine) => void;
    showItems?: boolean;
    muted?: boolean;
}) {
    return (
        <div
            className={cn(
                'mt-4 overflow-hidden rounded-xl border',
                muted && 'bg-muted/30',
            )}
        >
            <p className="flex items-center gap-1.5 border-b bg-muted/50 px-4 py-2 text-xs font-bold text-muted-foreground">
                {muted && <History className="size-3.5" aria-hidden="true" />}
                {title}
            </p>
            <ul className="divide-y">
                {lines.map((line) => (
                    <OrderRow
                        key={line.id}
                        line={line}
                        showItems={showItems}
                        onCollect={() => onCollect(line)}
                        onDeadBirds={() => onDeadBirds(line)}
                    />
                ))}
                {opening > 0 && (
                    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                        <div className="min-w-0 flex-1 basis-48">
                            <p className="font-semibold">{t('Old balance')}</p>
                            <p className="text-xs text-muted-foreground">
                                {t('From before the system')}
                            </p>
                        </div>
                        <Figure label={t('Left to pay')}>
                            <Money value={opening} tone="owed" />
                        </Figure>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onCollect()}
                            className="h-10 rounded-lg font-semibold print:hidden"
                        >
                            {t('Collect')}
                        </Button>
                    </li>
                )}
            </ul>
        </div>
    );
}

function OrderRow({
    line,
    showItems,
    onCollect,
    onDeadBirds,
}: {
    line: OrderLine;
    showItems: boolean;
    onCollect: () => void;
    onDeadBirds: () => void;
}) {
    const status = lineStatus(line);

    return (
        <li className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {line.number}
                    {!showItems && (
                        <span className="text-sm font-medium text-muted-foreground">
                            {formatDate(line.delivery_date)} ·{' '}
                            {daysAgoLabel(line.days_ago)}
                        </span>
                    )}
                    <StatusPill status={status} />
                    {line.waiting > 0 && (
                        <Pill tone="info" icon={Hourglass}>
                            {t(':amount waiting to clear', {
                                amount: formatRupees(line.waiting),
                            })}
                        </Pill>
                    )}
                </p>
                {showItems && (
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        {line.items.map((item, i) => (
                            <span
                                key={i}
                                className="flex items-center gap-1.5 whitespace-nowrap"
                            >
                                <TypeBadge type={item.poultry_type} iconOnly />
                                {formatQty(item.poultry_type, item.quantity)}
                                {item.rate !== null &&
                                    ` × ${formatTradeRate(item.poultry_type, item.rate)}`}
                            </span>
                        ))}
                        {line.driver && (
                            <span className="flex items-center gap-1 whitespace-nowrap">
                                <Truck
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                {line.driver}
                            </span>
                        )}
                    </p>
                )}
                {/* Why the bill is lower than what was delivered */}
                {line.deducted > 0 && (
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-status-critical-text">
                        <Bird className="size-4" aria-hidden="true" />
                        {t('Dead birds: :birds · :amount taken off the bill', {
                            birds: line.items
                                .filter((item) => item.dead_quantity > 0)
                                .map((item) =>
                                    formatBaseQty(
                                        item.poultry_type,
                                        item.dead_weight,
                                    ),
                                )
                                .join(', '),
                            amount: formatRupees(Math.round(line.deducted)),
                        })}
                        {line.dead_note && (
                            <span className="font-medium text-muted-foreground">
                                “{line.dead_note}”
                            </span>
                        )}
                    </p>
                )}
            </div>

            <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
                {line.deducted > 0 && (
                    <Figure label={t('Dead birds')}>
                        <span className="text-status-critical-text tabular-nums">
                            −{formatRupees(Math.round(line.deducted))}
                        </span>
                    </Figure>
                )}
                <Figure label={line.deducted > 0 ? t('New bill') : t('Bill')}>
                    <Money value={line.total} />
                </Figure>
                <Figure label={t('Paid to driver')}>
                    <Money value={line.paid_driver} />
                </Figure>
                {line.paid_office > 0 && (
                    <Figure label={t('Collected')}>
                        <Money value={line.paid_office} />
                    </Figure>
                )}
                {line.paid_credit > 0 && (
                    <Figure label={t('From their credit')}>
                        <Money value={line.paid_credit} />
                    </Figure>
                )}
                <Figure label={t('Left to pay')}>
                    <Money value={line.outstanding} tone="owed" />
                </Figure>
            </div>

            <Button
                variant="outline"
                onClick={onDeadBirds}
                title={t('The customer says some birds were dead')}
                className="h-10 rounded-lg px-3 font-semibold print:hidden"
            >
                <Bird />
                {t('Dead birds')}
            </Button>

            {line.outstanding > 0 ? (
                <Button
                    onClick={onCollect}
                    className="h-10 rounded-lg px-4 font-bold print:hidden"
                >
                    <HandCoins />
                    {t('Collect')}
                </Button>
            ) : (
                <span className="flex h-10 items-center gap-1.5 px-2 text-sm font-semibold text-status-good-text">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    {t('Closed')}
                </span>
            )}
        </li>
    );
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-20 text-end">
            <p className="text-[11px] font-semibold text-muted-foreground">
                {label}
            </p>
            <p className="text-sm font-semibold">{children}</p>
        </div>
    );
}

/**
 * Everything a customer owes, in cash, with no form: two presses on the same
 * button. The first one only asks "press again" with the amount, because the
 * list moves up after a payment and a quick second press would otherwise land
 * on the next customer.
 */
function PaidInFull({
    customerId,
    balance,
}: {
    customerId: number;
    balance: number;
}) {
    const [armed, setArmed] = useState(false);

    useEffect(() => {
        if (!armed) {
            return;
        }

        const timer = setTimeout(() => setArmed(false), 5000);

        return () => clearTimeout(timer);
    }, [armed]);

    const look =
        'h-12 flex-1 rounded-xl px-4 text-base font-bold text-white sm:flex-none';

    if (!armed) {
        return (
            <Button
                onClick={() => setArmed(true)}
                className={cn(look, 'bg-status-good hover:bg-status-good/90')}
            >
                <CheckCheck />
                {t('Paid in full, cash')}
            </Button>
        );
    }

    return (
        <PostButton
            action={PaymentController.store.form()}
            data={{ customer_id: customerId, amount: balance, method: 'cash' }}
            onDone={() => setArmed(false)}
            className={cn(
                look,
                'bg-brand-orange ring-4 ring-brand-orange/30 hover:bg-brand-orange/90',
            )}
        >
            <CheckCheck />
            {t('Press again: :amount', { amount: formatRupees(balance) })}
        </PostButton>
    );
}
