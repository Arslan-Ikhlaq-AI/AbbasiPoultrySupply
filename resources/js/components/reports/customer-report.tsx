import { Info, Receipt, ShoppingBag } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState, OrderStatusPill, TypeBadge } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatQty,
    formatWeighedQty,
    formatTradeRate,
    POULTRY,
    rateSuffix,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { formatDate } from './types';
import type {
    CustomerReport,
    ReportFilters,
    ReportItem,
    ReportOrder,
    ReportPayment,
} from './types';

const th = 'px-3 py-2.5 font-semibold whitespace-nowrap';
const td = 'px-3 py-3 align-top';
const money = 'text-end tabular-nums whitespace-nowrap';
const tableWrap =
    'hidden overflow-x-auto md:block print:block print:overflow-visible';
const table = 'w-full text-sm print:text-[10px]';
const cards = 'divide-y md:hidden print:hidden';

/** Rs 0 is quiet; money still owed is bold red. */
function Owed({ value }: { value: number }) {
    return (
        <span
            className={
                value > 0
                    ? 'font-bold text-status-critical-text'
                    : 'text-muted-foreground'
            }
        >
            {formatRupees(value)}
        </span>
    );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-end font-semibold tabular-nums">{children}</dd>
        </div>
    );
}

function Stat({
    label,
    value,
    sub,
    tone,
}: {
    label: string;
    value: string;
    sub?: string;
    tone?: 'critical' | 'good';
}) {
    return (
        <div className="rounded-2xl border bg-card p-4 print:break-inside-avoid">
            <dt className="text-xs font-semibold text-muted-foreground">
                {label}
            </dt>
            <dd
                className={cn(
                    'mt-1 text-lg leading-tight font-bold tabular-nums sm:text-xl',
                    tone === 'critical' && 'text-status-critical-text',
                    tone === 'good' && 'text-status-good-text',
                )}
            >
                {value}
            </dd>
            {sub && (
                <dd className="mt-1 text-xs font-medium text-muted-foreground">
                    {sub}
                </dd>
            )}
        </div>
    );
}

/** One line of an order: type, how much, at what rate. */
function ItemLine({
    item,
    delivered,
}: {
    item: ReportItem;
    delivered: boolean;
}) {
    const type = item.poultry_type;
    const quantity = delivered
        ? (item.delivered_quantity ?? 0)
        : item.ordered_quantity;
    const short = delivered && quantity !== item.ordered_quantity;

    return (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <TypeBadge type={type} />
            <span className="font-semibold whitespace-nowrap tabular-nums">
                {formatQty(type, quantity)}
            </span>
            {short && (
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {t('(ordered :quantity)', {
                        quantity: formatQty(type, item.ordered_quantity),
                    })}
                </span>
            )}
            {!delivered && (
                <span className="text-xs text-muted-foreground">
                    {t('ordered')}
                </span>
            )}
            {item.rate !== null && (
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    @ {formatTradeRate(type, item.rate)}
                    {rateSuffix(type)}
                    {item.discount > 0 &&
                        ' ' +
                            t('− :discount off', {
                                discount: formatTradeRate(type, item.discount),
                            })}
                </span>
            )}
            {delivered && (
                <span className="text-xs font-semibold whitespace-nowrap tabular-nums">
                    = {formatRupees(item.amount)}
                </span>
            )}
        </li>
    );
}

function Items({ row }: { row: ReportOrder }) {
    if (row.items.length === 0) {
        return <span className="text-muted-foreground">—</span>;
    }

    return (
        <ul className="grid gap-1.5">
            {row.items.map((item, i) => (
                <ItemLine key={i} item={item} delivered={row.delivered} />
            ))}
        </ul>
    );
}

/** "Not delivered" instead of Rs 0 for orders that have not been handed over. */
function Money({
    row,
    value,
    owed,
}: {
    row: ReportOrder;
    value: number;
    owed?: boolean;
}) {
    if (!row.delivered) {
        return <span className="text-muted-foreground">—</span>;
    }

    return owed ? <Owed value={value} /> : <>{formatRupees(value)}</>;
}

/* ------------------------------------------------------------------ */

function OrdersPanel({ report }: { report: CustomerReport }) {
    const { rows, totals } = report;

    return (
        <Panel>
            <PanelHeader
                title={t('Orders')}
                description={
                    totals.orders === 1
                        ? t(':count order in these days', {
                              count: totals.orders,
                          })
                        : t(':count orders in these days', {
                              count: totals.orders,
                          })
                }
            />

            {rows.length === 0 ? (
                <div className="p-5 sm:p-6">
                    <EmptyState
                        icon={ShoppingBag}
                        title={t('No orders in these days')}
                        description={t(
                            'Choose other dates or another type above.',
                        )}
                    />
                </div>
            ) : (
                <div className="mt-4">
                    {/* Phones: one card per order */}
                    <ul className={cn(cards, 'border-t')}>
                        {rows.map((row) => (
                            <li key={row.order_id} className="p-4">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <p className="font-bold">
                                        {formatDate(row.delivery_date)}
                                        <span className="ms-2 text-xs font-medium text-muted-foreground tabular-nums">
                                            {row.number}
                                        </span>
                                    </p>
                                    <OrderStatusPill status={row.status} />
                                </div>
                                <div className="mt-3 text-sm">
                                    <Items row={row} />
                                </div>
                                {row.delivered && (
                                    <dl className="mt-3 grid gap-1.5 text-sm">
                                        <Line label={t('Amount')}>
                                            {formatRupees(row.amount)}
                                        </Line>
                                        <Line label={t('Paid')}>
                                            {formatRupees(row.paid)}
                                        </Line>
                                        <Line label={t('Still receivable')}>
                                            <Owed value={row.owed} />
                                        </Line>
                                    </dl>
                                )}
                                {row.failure_reason && (
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        {row.failure_reason}
                                    </p>
                                )}
                            </li>
                        ))}
                    </ul>

                    <div className={tableWrap}>
                        <table className={table}>
                            <caption className="sr-only">
                                {t(
                                    'Every order in these days, with what it came to, what was paid and what is still receivable',
                                )}
                            </caption>
                            <thead className="text-start text-xs text-muted-foreground">
                                <tr className="border-y">
                                    <th
                                        scope="col"
                                        className={cn(th, 'ps-5 text-start')}
                                    >
                                        {t('Date')}
                                    </th>
                                    <th
                                        scope="col"
                                        className={cn(th, 'text-start')}
                                    >
                                        {t('Items')}
                                    </th>
                                    <th scope="col" className={cn(th, money)}>
                                        {t('Amount')}
                                    </th>
                                    <th scope="col" className={cn(th, money)}>
                                        {t('Paid')}
                                    </th>
                                    <th scope="col" className={cn(th, money)}>
                                        {t('Still receivable')}
                                    </th>
                                    <th
                                        scope="col"
                                        className={cn(th, 'pe-5 text-start')}
                                    >
                                        {t('Status')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row) => (
                                    <tr
                                        key={row.order_id}
                                        className="border-b print:break-inside-avoid"
                                    >
                                        <td
                                            className={cn(
                                                td,
                                                'ps-5 whitespace-nowrap',
                                            )}
                                        >
                                            {formatDate(row.delivery_date)}
                                            <span className="block text-xs text-muted-foreground tabular-nums">
                                                {row.number}
                                            </span>
                                        </td>
                                        <td className={td}>
                                            <Items row={row} />
                                            {row.failure_reason && (
                                                <span className="mt-1 block text-xs text-muted-foreground">
                                                    {row.failure_reason}
                                                </span>
                                            )}
                                        </td>
                                        <td
                                            className={cn(
                                                td,
                                                money,
                                                'font-bold',
                                            )}
                                        >
                                            <Money
                                                row={row}
                                                value={row.amount}
                                            />
                                        </td>
                                        <td className={cn(td, money)}>
                                            <Money row={row} value={row.paid} />
                                        </td>
                                        <td className={cn(td, money)}>
                                            <Money
                                                row={row}
                                                value={row.owed}
                                                owed
                                            />
                                        </td>
                                        <td className={cn(td, 'pe-5')}>
                                            <OrderStatusPill
                                                status={row.status}
                                            />
                                        </td>
                                    </tr>
                                ))}
                                {/* Totals sit in the body so print does not repeat them on every page */}
                                <tr className="border-t-2 font-bold print:break-inside-avoid">
                                    <th
                                        scope="row"
                                        colSpan={2}
                                        className={cn(td, 'ps-5 text-start')}
                                    >
                                        {totals.delivered_orders === 1
                                            ? t(
                                                  'Total · :count delivered order',
                                                  {
                                                      count: totals.delivered_orders,
                                                  },
                                              )
                                            : t(
                                                  'Total · :count delivered orders',
                                                  {
                                                      count: totals.delivered_orders,
                                                  },
                                              )}
                                    </th>
                                    <td className={cn(td, money)}>
                                        {formatRupees(totals.amount)}
                                    </td>
                                    <td className={cn(td, money)}>
                                        {formatRupees(totals.paid)}
                                    </td>
                                    <td className={cn(td, money)}>
                                        <Owed value={totals.owed} />
                                    </td>
                                    <td className={cn(td, 'pe-5')} />
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    {/* Phones: the totals under the cards */}
                    <dl className="grid gap-1.5 border-t p-4 text-sm font-bold md:hidden print:hidden">
                        <Line label={t('Total amount')}>
                            {formatRupees(totals.amount)}
                        </Line>
                        <Line label={t('Total paid')}>
                            {formatRupees(totals.paid)}
                        </Line>
                        <Line label={t('Total receivable')}>
                            <Owed value={totals.owed} />
                        </Line>
                    </dl>
                </div>
            )}
        </Panel>
    );
}

/* ------------------------------------------------------------------ */

function PaymentFor({ payment }: { payment: ReportPayment }) {
    return payment.order_number ? (
        <span className="tabular-nums">{payment.order_number}</span>
    ) : (
        <span className="text-muted-foreground">
            {t('Opening balance / advance')}
        </span>
    );
}

function TakenBy({ payment }: { payment: ReportPayment }) {
    return (
        <>
            {payment.method}
            <span className="block text-xs text-muted-foreground">
                {payment.source === 'delivery'
                    ? t('Driver, at delivery')
                    : (payment.collected_by ?? t('Cashier'))}
            </span>
        </>
    );
}

function PaymentsPanel({ report }: { report: CustomerReport }) {
    const { payments, totals } = report;

    return (
        <Panel>
            <PanelHeader
                title={t('Money received')}
                description={t(
                    'Every payment from this customer in these days, for all types.',
                )}
            />

            {payments.length === 0 ? (
                <div className="p-5 sm:p-6">
                    <EmptyState
                        icon={Receipt}
                        title={t('No money received in these days')}
                    />
                </div>
            ) : (
                <div className="mt-4">
                    <ul className={cn(cards, 'border-t')}>
                        {payments.map((p) => (
                            <li
                                key={p.payment_id}
                                className="flex items-start justify-between gap-3 p-4 text-sm"
                            >
                                <div className="min-w-0">
                                    <p className="font-semibold">
                                        {formatDate(p.paid_on)}
                                        <span className="ms-2 text-xs font-medium text-muted-foreground">
                                            <PaymentFor payment={p} />
                                        </span>
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {p.method} ·{' '}
                                        {p.source === 'delivery'
                                            ? t('Driver, at delivery')
                                            : (p.collected_by ?? t('Cashier'))}
                                    </p>
                                </div>
                                <span className="font-bold whitespace-nowrap tabular-nums">
                                    {formatRupees(p.amount)}
                                </span>
                            </li>
                        ))}
                        <li className="flex justify-between gap-3 p-4 text-sm font-bold">
                            <span>{t('Total received')}</span>
                            <span className="tabular-nums">
                                {formatRupees(totals.received)}
                            </span>
                        </li>
                    </ul>

                    <div className={tableWrap}>
                        <table className={table}>
                            <caption className="sr-only">
                                {t('Money received from this customer')}
                            </caption>
                            <thead className="text-start text-xs text-muted-foreground">
                                <tr className="border-y">
                                    <th
                                        scope="col"
                                        className={cn(th, 'ps-5 text-start')}
                                    >
                                        {t('Date')}
                                    </th>
                                    <th
                                        scope="col"
                                        className={cn(th, 'text-start')}
                                    >
                                        {t('Receipt')}
                                    </th>
                                    <th
                                        scope="col"
                                        className={cn(th, 'text-start')}
                                    >
                                        {t('For')}
                                    </th>
                                    <th
                                        scope="col"
                                        className={cn(th, 'text-start')}
                                    >
                                        {t('How')}
                                    </th>
                                    <th
                                        scope="col"
                                        className={cn(th, money, 'pe-5')}
                                    >
                                        {t('Amount')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {payments.map((p) => (
                                    <tr
                                        key={p.payment_id}
                                        className="border-b print:break-inside-avoid"
                                    >
                                        <td
                                            className={cn(
                                                td,
                                                'ps-5 whitespace-nowrap',
                                            )}
                                        >
                                            {formatDate(p.paid_on)}
                                        </td>
                                        <td
                                            className={cn(
                                                td,
                                                'text-xs tabular-nums',
                                            )}
                                        >
                                            {p.receipt}
                                        </td>
                                        <td className={td}>
                                            <PaymentFor payment={p} />
                                        </td>
                                        <td className={td}>
                                            <TakenBy payment={p} />
                                        </td>
                                        <td
                                            className={cn(
                                                td,
                                                money,
                                                'pe-5 font-semibold',
                                            )}
                                        >
                                            {formatRupees(p.amount)}
                                        </td>
                                    </tr>
                                ))}
                                <tr className="border-t-2 font-bold print:break-inside-avoid">
                                    <th
                                        scope="row"
                                        colSpan={4}
                                        className={cn(td, 'ps-5 text-start')}
                                    >
                                        {t('Total received')}
                                    </th>
                                    <td className={cn(td, money, 'pe-5')}>
                                        {formatRupees(totals.received)}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </Panel>
    );
}

/* ------------------------------------------------------------------ */

/** The running account: what was owed before, what was added, what came in. */
function AccountPanel({
    report,
    from,
    to,
}: {
    report: CustomerReport;
    from: string;
    to: string;
}) {
    const { account } = report;

    return (
        <Panel className="print:break-inside-avoid">
            <PanelHeader
                title={t('Account')}
                description={t('All types, including the opening balance.')}
            />
            <dl className="grid gap-2 p-5 text-sm sm:p-6">
                <Line
                    label={t('Receivable before :date', { date: formatDate(from) })}
                >
                    {formatRupees(account.brought_forward)}
                </Line>
                <Line label={t('+ Delivered in these days')}>
                    {formatRupees(account.billed)}
                </Line>
                <Line label={t('− Received in these days')}>
                    {formatRupees(account.received)}
                </Line>
                <div className="my-1 border-t" />
                <div className="flex items-baseline justify-between gap-3 text-base">
                    <dt className="font-bold">
                        {t('Receivable at end of :date', { date: formatDate(to) })}
                    </dt>
                    <dd className="text-end font-bold tabular-nums">
                        <Owed value={account.closing} />
                    </dd>
                </div>
                {account.now !== account.closing && (
                    <Line label={t('Receivable today')}>
                        <Owed value={account.now} />
                    </Line>
                )}
                {account.closing < 0 && (
                    <p className="text-xs text-muted-foreground">
                        {t(
                            'A minus amount means the customer paid in advance.',
                        )}
                    </p>
                )}
            </dl>
        </Panel>
    );
}

function TypesPanel({ report }: { report: CustomerReport }) {
    const { types } = report;

    if (types.length === 0) {
        return null;
    }

    return (
        <Panel className="print:break-inside-avoid">
            <PanelHeader
                title={t('Quantity bought')}
                description={t('Delivered quantity by type.')}
            />
            <ul className="grid gap-3 p-5 sm:p-6">
                {types.map((type) => (
                    <li
                        key={type.poultry_type}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
                    >
                        <div className="flex items-center gap-2">
                            <TypeBadge type={type.poultry_type} />
                            <span className="text-xs text-muted-foreground">
                                {type.orders === 1
                                    ? t(':count order', { count: type.orders })
                                    : t(':count orders', {
                                          count: type.orders,
                                      })}
                            </span>
                        </div>
                        <div className="text-end">
                            <p className="font-bold tabular-nums">
                                {formatWeighedQty(
                                    type.poultry_type,
                                    type.quantity,
                                    type.weight,
                                )}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                                {formatRupees(type.amount)}
                                {type.average_rate !== null &&
                                    ' · ' +
                                        t('avg :rate', {
                                            rate:
                                                formatTradeRate(
                                                    type.poultry_type,
                                                    type.average_rate,
                                                ) +
                                                rateSuffix(type.poultry_type),
                                        })}
                            </p>
                        </div>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

/* ------------------------------------------------------------------ */

export function CustomerReportView({
    report,
    filters,
}: {
    report: CustomerReport;
    filters: ReportFilters;
}) {
    const { totals } = report;
    const type: PoultryType | null = filters.type;
    const typeNote =
        type !== null &&
        report.rows.some((row) => row.delivered && row.amount > 0);

    return (
        <div className="flex flex-col gap-6">
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
                <Stat
                    label={t('Orders')}
                    value={String(totals.delivered_orders)}
                    sub={
                        totals.not_delivered_orders > 0
                            ? t('+ :count not delivered', {
                                  count: totals.not_delivered_orders,
                              })
                            : t('delivered')
                    }
                />
                <Stat
                    label={t('Bought from us')}
                    value={formatRupees(totals.amount)}
                />
                <Stat
                    label={t('Paid to us')}
                    value={formatRupees(totals.paid)}
                    sub={
                        totals.paid_at_delivery > 0
                            ? t(':amount at delivery', {
                                  amount: formatRupees(totals.paid_at_delivery),
                              })
                            : undefined
                    }
                    tone={totals.paid > 0 ? 'good' : undefined}
                />
                <Stat
                    label={t('Still receivable')}
                    value={formatRupees(totals.owed)}
                    sub={t('on these orders')}
                    tone={totals.owed > 0 ? 'critical' : undefined}
                />
            </dl>

            {typeNote && (
                <p className="flex items-start gap-2.5 rounded-xl border border-brand-blue/25 bg-brand-blue/[0.06] px-4 py-3 text-sm font-medium">
                    <Info
                        className="mt-0.5 size-4 shrink-0 text-brand-blue dark:text-blue-300"
                        aria-hidden="true"
                    />
                    <span>
                        {t(
                            'Only :type is counted. When an order also had other types, what was paid on it is shared between the types by amount.',
                            { type: POULTRY[type].label },
                        )}
                    </span>
                </p>
            )}

            <OrdersPanel report={report} />

            <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                <TypesPanel report={report} />
                <AccountPanel
                    report={report}
                    from={filters.from}
                    to={filters.to}
                />
            </div>

            <PaymentsPanel report={report} />
        </div>
    );
}
