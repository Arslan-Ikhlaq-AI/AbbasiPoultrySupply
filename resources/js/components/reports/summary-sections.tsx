import type { ReactNode } from 'react';
import { OrderStatusPill, TypeBadge } from '@/components/app';
import {
    Empty,
    Money,
    Section,
    num,
    tableClass,
    td,
    th,
    theadClass,
} from '@/components/settlements/settlement-ui';
import { formatRupees } from '@/lib/format';
import { dateLocale, t } from '@/lib/i18n';
import { formatQty, formatTradeRate, rateSuffix } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { ExpenseRow, OverallReport } from './summary-types';
import { formatDate } from './types';

const wrap = 'overflow-x-auto print:overflow-visible';
const totalRow = 'border-t-2 font-bold print:break-inside-avoid';
const bodyRow = 'border-b last:border-b-0 print:break-inside-avoid';

/** A label and a figure on one line. */
function Line({
    label,
    children,
    strong,
    sub,
}: {
    label: ReactNode;
    children: ReactNode;
    strong?: boolean;
    sub?: boolean;
}) {
    return (
        <div
            className={cn(
                'flex items-baseline justify-between gap-3',
                strong && 'border-t pt-2 text-base font-bold',
                sub && 'ps-4 text-xs',
            )}
        >
            <dt className={cn(!strong && 'text-muted-foreground')}>{label}</dt>
            <dd className="text-end font-semibold tabular-nums">{children}</dd>
        </div>
    );
}

function Lines({ children }: { children: ReactNode }) {
    return <dl className="grid gap-2 p-5 text-sm sm:p-6">{children}</dl>;
}

const plural = (count: number, one: string, many: string) =>
    t(count === 1 ? one : many, { count });

/* ------------------------------------------------------------------ */

export function ProfitPanel({ report }: { report: OverallReport }) {
    const r = report.result;

    return (
        <Section
            title={t('Profit and loss')}
            description={t(
                'An estimate: what was sold is costed at the average buying rate.',
            )}
        >
            <Lines>
                <Line label={t('Sales (delivered)')}>
                    {formatRupees(r.sales)}
                </Line>
                <Line label={t('− Cost of what was sold')}>
                    {formatRupees(r.cost_of_sales)}
                </Line>
                <Line label={t('Gross profit')} strong>
                    <Money value={r.gross_profit} tone="diff" />
                </Line>
                <Line label={t('− Expenses')}>{formatRupees(r.expenses)}</Line>
                <Line label={t('− Driver payments')}>
                    {formatRupees(r.driver_payments)}
                </Line>
                <Line label={t('Net profit')} strong>
                    <Money value={r.net_profit} tone="diff" />
                </Line>
            </Lines>
        </Section>
    );
}

export function OrdersPanel({ report }: { report: OverallReport }) {
    const { statuses, totals } = report.orders;

    return (
        <Section
            title={t('Orders')}
            description={plural(
                totals.orders,
                ':count order in these days',
                ':count orders in these days',
            )}
        >
            {totals.orders === 0 ? (
                <Empty>{t('No orders in these days.')}</Empty>
            ) : (
                <Lines>
                    {statuses.map((s) => (
                        <Line
                            key={s.status}
                            label={<OrderStatusPill status={s.status} />}
                        >
                            {s.orders}
                        </Line>
                    ))}
                    <Line label={t('Customers delivered to')} strong>
                        {totals.customers}
                    </Line>
                    <Line label={t('Delivered amount')}>
                        {formatRupees(totals.amount)}
                    </Line>
                    <Line label={t('Paid on these orders')}>
                        {formatRupees(totals.paid)}
                    </Line>
                    <Line label={t('Still receivable on these orders')}>
                        <Money value={totals.owed} tone="owed" />
                    </Line>
                </Lines>
            )}
        </Section>
    );
}

/* ------------------------------------------------------------------ */

export function TypesTable({ report }: { report: OverallReport }) {
    const types = report.types;

    return (
        <Section
            title={t('By type')}
            description={t(
                'What was bought from vendors, sold to customers and lost, for each type.',
            )}
        >
            <div className={wrap}>
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={cn(th, 'ps-5')}>{t('Type')}</th>
                            <th className={cn(th, num)}>{t('Bought')}</th>
                            <th className={cn(th, num)}>{t('Buy rate')}</th>
                            <th className={cn(th, num)}>{t('Sold')}</th>
                            <th className={cn(th, num)}>{t('Sell rate')}</th>
                            <th className={cn(th, num)}>{t('Lost')}</th>
                            <th className={cn(th, num, 'pe-5')}>
                                {t('Profit')}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {types.map((type) => (
                            <tr key={type.poultry_type} className={bodyRow}>
                                <td className={cn(td, 'ps-5')}>
                                    <TypeBadge type={type.poultry_type} />
                                </td>
                                <td className={cn(td, num)}>
                                    {formatQty(
                                        type.poultry_type,
                                        type.bought_quantity,
                                    )}
                                    <span className="block text-xs text-muted-foreground">
                                        {formatRupees(type.bought_amount)}
                                    </span>
                                </td>
                                <td className={cn(td, num)}>
                                    {type.buy_rate > 0
                                        ? formatTradeRate(
                                              type.poultry_type,
                                              type.buy_rate,
                                          ) + rateSuffix(type.poultry_type)
                                        : '—'}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatQty(
                                        type.poultry_type,
                                        type.sold_quantity,
                                    )}
                                    <span className="block text-xs text-muted-foreground">
                                        {formatRupees(type.sold_amount)}
                                    </span>
                                </td>
                                <td className={cn(td, num)}>
                                    {type.sell_rate !== null
                                        ? formatTradeRate(
                                              type.poultry_type,
                                              type.sell_rate,
                                          ) + rateSuffix(type.poultry_type)
                                        : '—'}
                                </td>
                                <td
                                    className={cn(
                                        td,
                                        num,
                                        type.lost_quantity > 0 &&
                                            'font-semibold text-status-critical-text',
                                    )}
                                >
                                    {formatQty(
                                        type.poultry_type,
                                        type.lost_quantity,
                                    )}
                                </td>
                                <td className={cn(td, num, 'pe-5')}>
                                    <Money value={type.profit} tone="diff" />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Section>
    );
}

/* ------------------------------------------------------------------ */

export function PurchasesPanel({ report }: { report: OverallReport }) {
    const { purchases, vendor_payments: payments } = report;

    return (
        <Section
            title={t('Vendor purchases')}
            description={plural(
                purchases.totals.vendors,
                'From :count vendor',
                'From :count vendors',
            )}
        >
            <Lines>
                {purchases.kinds.map((k) => (
                    <Line
                        key={k.kind}
                        label={
                            <>
                                {t(k.label)}{' '}
                                <span className="text-xs">({k.purchases})</span>
                            </>
                        }
                    >
                        {formatRupees(k.amount)}
                    </Line>
                ))}
                <Line
                    label={plural(
                        purchases.totals.purchases,
                        'Bought · :count purchase',
                        'Bought · :count purchases',
                    )}
                    strong
                >
                    {formatRupees(purchases.totals.amount)}
                </Line>
                <Line
                    label={plural(
                        payments.totals.payments,
                        'Paid to vendors · :count payment',
                        'Paid to vendors · :count payments',
                    )}
                    strong
                >
                    {formatRupees(payments.totals.amount)}
                </Line>
                {payments.methods.map((m) => (
                    <Line key={m.method} label={t(m.label)} sub>
                        {formatRupees(m.amount)}
                    </Line>
                ))}
            </Lines>
        </Section>
    );
}

export function CollectionsPanel({ report }: { report: OverallReport }) {
    const { collections } = report;
    const c = collections.totals;

    return (
        <Section
            title={t('Money received from customers')}
            description={plural(
                c.customers,
                'From :count customer',
                'From :count customers',
            )}
        >
            <Lines>
                <Line label={t('At delivery (drivers)')}>
                    {formatRupees(c.at_delivery)}
                </Line>
                <Line label={t('Later (cashier)')}>
                    {formatRupees(c.later)}
                </Line>
                <Line
                    label={plural(
                        c.receipts,
                        'Received · :count receipt',
                        'Received · :count receipts',
                    )}
                    strong
                >
                    {formatRupees(c.amount)}
                </Line>
                {collections.methods.map((m) => (
                    <Line key={m.method} label={t(m.label)} sub>
                        {formatRupees(m.amount)}
                    </Line>
                ))}
            </Lines>
        </Section>
    );
}

/* ------------------------------------------------------------------ */

export function VendorsTable({ report }: { report: OverallReport }) {
    const { rows, totals } = report.vendors;

    return (
        <Section
            title={t('Vendors')}
            description={t('Each vendor we bought from or paid in these days.')}
        >
            {rows.length === 0 ? (
                <Empty>{t('No vendor purchases or payments.')}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={cn(th, 'ps-5')}>
                                    {t('Vendor')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Purchases')}
                                </th>
                                <th className={cn(th, num)}>{t('Bought')}</th>
                                <th className={cn(th, num)}>{t('Paid')}</th>
                                <th className={cn(th, num, 'pe-5')}>
                                    {t('Payable now')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((v) => (
                                <tr key={v.vendor_id} className={bodyRow}>
                                    <td
                                        className={cn(td, 'ps-5 font-semibold')}
                                    >
                                        {v.name}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {v.purchases}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(v.bought)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(v.paid)}
                                    </td>
                                    <td className={cn(td, num, 'pe-5')}>
                                        <Money value={v.owed_now} tone="owed" />
                                    </td>
                                </tr>
                            ))}
                            <tr className={totalRow}>
                                <th
                                    scope="row"
                                    className={cn(td, 'ps-5 text-start')}
                                >
                                    {t('Total')}
                                </th>
                                <td className={cn(td, num)}>
                                    {totals.purchases}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.bought)}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.paid)}
                                </td>
                                <td className={cn(td, num, 'pe-5')}>
                                    <Money
                                        value={totals.owed_now}
                                        tone="owed"
                                    />
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}

export function CustomersTable({ report }: { report: OverallReport }) {
    const { rows, totals, new: added } = report.customers;

    return (
        <Section
            title={t('Customers')}
            description={
                added > 0
                    ? plural(
                          added,
                          'Each customer we delivered to or took money from. :count new customer added.',
                          'Each customer we delivered to or took money from. :count new customers added.',
                      )
                    : t('Each customer we delivered to or took money from.')
            }
        >
            {rows.length === 0 ? (
                <Empty>{t('No deliveries or payments.')}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={cn(th, 'ps-5')}>
                                    {t('Customer')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Delivered orders')}
                                </th>
                                <th className={cn(th, num)}>{t('Billed')}</th>
                                <th className={cn(th, num)}>{t('Received')}</th>
                                <th className={cn(th, num, 'pe-5')}>
                                    {t('Receivable now')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((c) => (
                                <tr key={c.customer_id} className={bodyRow}>
                                    <td className={cn(td, 'ps-5')}>
                                        <span className="font-semibold">
                                            {c.name}
                                        </span>
                                        {c.area && (
                                            <span className="block text-xs text-muted-foreground">
                                                {c.area}
                                            </span>
                                        )}
                                    </td>
                                    <td className={cn(td, num)}>{c.orders}</td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(c.billed)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(c.received)}
                                    </td>
                                    <td className={cn(td, num, 'pe-5')}>
                                        <Money value={c.owed_now} tone="owed" />
                                    </td>
                                </tr>
                            ))}
                            <tr className={totalRow}>
                                <th
                                    scope="row"
                                    className={cn(td, 'ps-5 text-start')}
                                >
                                    {t('Total')}
                                </th>
                                <td className={cn(td, num)}>{totals.orders}</td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.billed)}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.received)}
                                </td>
                                <td className={cn(td, num, 'pe-5')}>
                                    <Money
                                        value={totals.owed_now}
                                        tone="owed"
                                    />
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}

/* ------------------------------------------------------------------ */

function ExpenseTable({
    rows,
    showDriver,
    totals,
}: {
    rows: ExpenseRow[];
    showDriver?: boolean;
    totals: { amount: number; paid: number; remaining: number };
}) {
    return (
        <div className={wrap}>
            <table className={tableClass}>
                <thead className={theadClass}>
                    <tr>
                        <th className={cn(th, 'ps-5')}>{t('Date')}</th>
                        {showDriver && <th className={th}>{t('Driver')}</th>}
                        <th className={th}>{t('Name')}</th>
                        <th className={cn(th, num)}>{t('Amount')}</th>
                        <th className={cn(th, num)}>{t('Paid')}</th>
                        <th className={cn(th, num, 'pe-5')}>
                            {t('Remaining')}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((e) => (
                        <tr key={e.id} className={bodyRow}>
                            <td className={cn(td, 'ps-5 whitespace-nowrap')}>
                                {formatDate(e.date)}
                            </td>
                            {showDriver && (
                                <td className={cn(td, 'font-semibold')}>
                                    {e.driver}
                                </td>
                            )}
                            <td className={td}>
                                {e.name}
                                {e.reason && (
                                    <span className="block text-xs text-muted-foreground">
                                        {e.reason}
                                    </span>
                                )}
                            </td>
                            <td className={cn(td, num)}>
                                {formatRupees(e.amount)}
                            </td>
                            <td className={cn(td, num)}>
                                {formatRupees(e.paid)}
                            </td>
                            <td className={cn(td, num, 'pe-5')}>
                                <Money value={e.remaining} tone="owed" />
                            </td>
                        </tr>
                    ))}
                    <tr className={totalRow}>
                        <th
                            scope="row"
                            colSpan={showDriver ? 3 : 2}
                            className={cn(td, 'ps-5 text-start')}
                        >
                            {t('Total')}
                        </th>
                        <td className={cn(td, num)}>
                            {formatRupees(totals.amount)}
                        </td>
                        <td className={cn(td, num)}>
                            {formatRupees(totals.paid)}
                        </td>
                        <td className={cn(td, num, 'pe-5')}>
                            <Money value={totals.remaining} tone="owed" />
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
}

export function ExpensesSection({ report }: { report: OverallReport }) {
    const { rows, groups, totals } = report.expenses;

    return (
        <Section
            title={t('Expenses')}
            description={plural(
                totals.count,
                ':count expense in these days (not counting driver payments).',
                ':count expenses in these days (not counting driver payments).',
            )}
        >
            {rows.length === 0 ? (
                <Empty>{t('No expenses in these days.')}</Empty>
            ) : (
                <>
                    {groups.length > 1 && (
                        <div className="flex flex-wrap gap-2 border-b px-5 py-4 sm:px-6">
                            {groups.map((g) => (
                                <span
                                    key={g.name}
                                    className="rounded-lg bg-muted px-3 py-1.5 text-xs font-semibold"
                                >
                                    {g.name} ·{' '}
                                    <span className="tabular-nums">
                                        {formatRupees(g.amount)}
                                    </span>
                                </span>
                            ))}
                        </div>
                    )}
                    <ExpenseTable rows={rows} totals={totals} />
                </>
            )}
        </Section>
    );
}

export function DriversSection({ report }: { report: OverallReport }) {
    const { rows, totals } = report.drivers;
    const payments = report.driver_payments;

    return (
        <Section
            title={t('Drivers')}
            description={t(
                'Trips, deliveries, money taken at the door, and what was paid to each driver (salary, wages, advances).',
            )}
        >
            {rows.length === 0 ? (
                <Empty>{t('No driver work or payments in these days.')}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={cn(th, 'ps-5')}>
                                    {t('Driver')}
                                </th>
                                <th className={cn(th, num)}>{t('Trips')}</th>
                                <th className={cn(th, num)}>
                                    {t('Deliveries')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Delivered amount')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Taken at delivery')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Paid to driver')}
                                </th>
                                <th className={cn(th, num, 'pe-5')}>
                                    {t('Pay still due')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((d) => (
                                <tr key={d.driver_id} className={bodyRow}>
                                    <td
                                        className={cn(td, 'ps-5 font-semibold')}
                                    >
                                        {d.name}
                                    </td>
                                    <td className={cn(td, num)}>{d.trips}</td>
                                    <td className={cn(td, num)}>
                                        {d.deliveries}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(d.delivered_amount)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(d.collected)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(d.paid)}
                                    </td>
                                    <td className={cn(td, num, 'pe-5')}>
                                        <Money
                                            value={d.pay_remaining}
                                            tone="owed"
                                        />
                                    </td>
                                </tr>
                            ))}
                            <tr className={totalRow}>
                                <th
                                    scope="row"
                                    className={cn(td, 'ps-5 text-start')}
                                >
                                    {t('Total')}
                                </th>
                                <td className={cn(td, num)}>{totals.trips}</td>
                                <td className={cn(td, num)}>
                                    {totals.deliveries}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.delivered_amount)}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.collected)}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(totals.paid)}
                                </td>
                                <td className={cn(td, num, 'pe-5')}>
                                    <Money
                                        value={totals.pay_remaining}
                                        tone="owed"
                                    />
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            )}

            {payments.rows.length > 0 && (
                <>
                    <h3 className="border-y bg-muted/30 px-5 py-2.5 text-sm font-bold sm:px-6">
                        {t('Driver payments')}
                    </h3>
                    <ExpenseTable
                        rows={payments.rows}
                        totals={payments.totals}
                        showDriver
                    />
                </>
            )}
        </Section>
    );
}

/* ------------------------------------------------------------------ */

export function CashPanel({ report }: { report: OverallReport }) {
    const c = report.cash;

    return (
        <Section
            title={t('Money in and out')}
            description={t(
                'Expenses and driver pay count what has been paid on them so far.',
            )}
        >
            <Lines>
                <Line label={t('Received from customers')}>
                    {formatRupees(c.in)}
                </Line>
                <Line label={t('− Paid to vendors')}>
                    {formatRupees(c.out_vendors)}
                </Line>
                <Line label={t('− Expenses paid')}>
                    {formatRupees(c.out_expenses)}
                </Line>
                <Line label={t('− Paid to drivers')}>
                    {formatRupees(c.out_drivers)}
                </Line>
                <Line label={t('Money in less money out')} strong>
                    <Money value={c.net} tone="diff" />
                </Line>
            </Lines>
        </Section>
    );
}

export function StandingPanel({ report }: { report: OverallReport }) {
    const now = report.now;

    return (
        <Section
            title={t('Where we stand today')}
            description={t('Whatever dates are chosen above.')}
        >
            <Lines>
                <Line
                    label={plural(
                        now.customers_owing,
                        'Receivable from customers (:count customer)',
                        'Receivable from customers (:count customers)',
                    )}
                >
                    <Money value={now.outstanding} tone="owed" />
                </Line>
                <Line label={t('Payable to vendors')}>
                    <Money value={now.vendor_payable} tone="owed" />
                </Line>
                <Line label={t('Stock value (warehouse and vehicles)')}>
                    {formatRupees(now.stock_value)}
                </Line>
            </Lines>
        </Section>
    );
}

/* ------------------------------------------------------------------ */

const monthYear = new Intl.DateTimeFormat(dateLocale, {
    month: 'long',
    year: 'numeric',
});

/** "2026-12" -> "December 2026" */
const monthName = (period: string) =>
    monthYear.format(
        new Date(Number(period.slice(0, 4)), Number(period.slice(5, 7)) - 1, 1),
    );

export function PeriodsTable({ report }: { report: OverallReport }) {
    const { by, rows } = report.periods;
    const sum = (key: keyof (typeof rows)[number]) =>
        rows.reduce((total, row) => total + Number(row[key]), 0);
    const busy = rows.filter(
        (r) =>
            r.orders +
                r.sales +
                r.purchases +
                r.expenses +
                r.received +
                r.paid_vendors >
            0,
    );

    return (
        <Section
            title={by === 'month' ? t('Month by month') : t('Day by day')}
            description={
                busy.length < rows.length
                    ? t('Days with nothing in them are left out.')
                    : undefined
            }
        >
            {busy.length === 0 ? (
                <Empty>{t('Nothing happened in these days.')}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={cn(th, 'ps-5')}>
                                    {by === 'month' ? t('Month') : t('Date')}
                                </th>
                                <th className={cn(th, num)}>{t('Orders')}</th>
                                <th className={cn(th, num)}>{t('Sales')}</th>
                                <th className={cn(th, num)}>
                                    {t('Purchases')}
                                </th>
                                <th className={cn(th, num)}>{t('Expenses')}</th>
                                <th className={cn(th, num)}>{t('Received')}</th>
                                <th className={cn(th, num, 'pe-5')}>
                                    {t('Paid to vendors')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {busy.map((p) => (
                                <tr key={p.period} className={bodyRow}>
                                    <td
                                        className={cn(
                                            td,
                                            'ps-5 whitespace-nowrap',
                                        )}
                                    >
                                        {by === 'month'
                                            ? monthName(p.period)
                                            : formatDate(p.period)}
                                    </td>
                                    <td className={cn(td, num)}>{p.orders}</td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(p.sales)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(p.purchases)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(p.expenses)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(p.received)}
                                    </td>
                                    <td className={cn(td, num, 'pe-5')}>
                                        {formatRupees(p.paid_vendors)}
                                    </td>
                                </tr>
                            ))}
                            <tr className={totalRow}>
                                <th
                                    scope="row"
                                    className={cn(td, 'ps-5 text-start')}
                                >
                                    {t('Total')}
                                </th>
                                <td className={cn(td, num)}>{sum('orders')}</td>
                                <td className={cn(td, num)}>
                                    {formatRupees(sum('sales'))}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(sum('purchases'))}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(sum('expenses'))}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(sum('received'))}
                                </td>
                                <td className={cn(td, num, 'pe-5')}>
                                    {formatRupees(sum('paid_vendors'))}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}
