import { Link } from '@inertiajs/react';
import {
    ArrowDownLeft,
    ArrowUpRight,
    CheckCircle2,
    CircleDashed,
    Hourglass,
    Printer,
    Truck,
    UserRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { DateNav, Page, Pill, TypeBadge } from '@/components/app';
import { ExpenseStatusPill } from '@/components/expenses/expense-status';
import { MoneyAccounts } from '@/components/money/money-accounts';
import type { Accounts } from '@/components/money/types';
import { PRINT_CSS } from '@/components/reports/print-css';
import { CashSummary } from '@/components/reports/cash-summary';
import type { DayCash, RangeBalance } from '@/components/reports/cash-summary';
import {
    Empty,
    Money,
    num,
    PrintHeading,
    Section,
    tableClass,
    td,
    th,
    theadClass,
    Tiles,
} from '@/components/settlements/settlement-ui';
import type {
    AccountReport,
    DriverDay,
    DriverTotals,
    ExpenseLine,
} from '@/components/settlements/types';
import { Button } from '@/components/ui/button';
import { formatDayMedium, formatDayShort, formatRupees } from '@/lib/format';
import { dateLocale, t } from '@/lib/i18n';
import { formatQty, formatTradeRate } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { daily as dailyRoute } from '@/routes/reports';
import {
    accounts as accountSettlement,
    drivers as driverSettlement,
} from '@/routes/settlements';
import type { DateNavProps } from '@/types/app';

/* ------------------------------------------------------------------ */
/* What the server sends (App\Services\DaySummaryService::day)          */
/* ------------------------------------------------------------------ */

type DayRow = {
    date: string;
    orders: number;
    customers: number;
    sales: number;
    /** Still unpaid now from that day's deliveries. */
    unpaid: number;
    at_delivery: number;
    by_accountant: number;
    received: number;
    purchases: number;
    paid_vendors: number;
    expenses: number;
    salaries: number;
    gross_profit: number;
    net_profit: number;
    /** previous + today = total, which goes to the next day. */
    previous_cash: number;
    today_cash: number;
    total_cash: number;
    /** Which of the three a person set. */
    cash_set: ('previous' | 'today' | 'total')[];
    driver_settled: boolean;
    account_settled: boolean;
};

type TypeRow = {
    poultry_type: PoultryType;
    bought_quantity: number;
    bought_amount: number;
    buy_rate: number | null;
    sold_quantity: number;
    sold_amount: number;
    sell_rate: number | null;
    profit: number;
};

type ReceiptPart = {
    order_id: number | null;
    number: string | null;
    delivery_date: string | null;
    kind: 'same_day' | 'earlier' | 'opening' | 'advance';
    amount: number;
};

type Receipt = {
    receipt: string;
    customer: { id: number; name: string; area: string | null };
    amount: number;
    method: string;
    method_label: string;
    source: 'delivery' | 'collection';
    taken_by: string | null;
    waiting: boolean;
    for: ReceiptPart[];
};

type SettledState = {
    settled: boolean;
    settled_at: string | null;
    settled_by: string | null;
};

type Props = DateNavProps & {
    day: DayRow;
    balance: DayCash;
    accounts: Accounts;
    types: TypeRow[];
    delivered: {
        drivers: Pick<
            DriverDay,
            'driver' | 'vehicle' | 'shift' | 'deliveries' | 'totals'
        >[];
        totals: DriverTotals;
    };
    received: {
        rows: Receipt[];
        totals: {
            receipts: number;
            amount: number;
            at_delivery: number;
            by_accountant: number;
            for_same_day: number;
            for_earlier: number;
            advance: number;
            cash: number;
            other: number;
            waiting: number;
        };
    };
    driver_cash: AccountReport['drivers'];
    vendors: AccountReport['vendors'];
    customers: AccountReport['customers'];
    expenses: AccountReport['expenses'];
    salaries: AccountReport['salaries'];
    cash: AccountReport['cash'];
    settlements: { driver: SettledState; account: SettledState };
    month: {
        from: string;
        to: string;
        rows: DayRow[];
        totals: Record<
            | 'orders'
            | 'sales'
            | 'unpaid'
            | 'at_delivery'
            | 'by_accountant'
            | 'received'
            | 'purchases'
            | 'paid_vendors'
            | 'expenses'
            | 'salaries'
            | 'gross_profit'
            | 'net_profit',
            number
        >;
        balance: RangeBalance;
    };
};

const monthName = new Intl.DateTimeFormat(dateLocale, {
    month: 'long',
    year: 'numeric',
});

/**
 * One day of the business in full: what the drivers delivered (driver
 * settlement) next to what money came in (account settlement), with
 * purchases, expenses and profit, then every day of the month in a table.
 * Read only: days are settled on the two settlement pages.
 */
export default function DailySummary({
    day,
    balance,
    accounts,
    types,
    delivered,
    received,
    driver_cash,
    vendors,
    customers,
    expenses,
    salaries,
    cash,
    settlements,
    month,
    ...nav
}: Props) {
    return (
        <Page
            eyebrow={t('Reports')}
            title={t('Full details of the day')}
            description={t(
                'What was delivered and what was received on the day, side by side, with purchases, expenses and profit. Nothing is settled here.',
            )}
            actions={
                <Button
                    variant="outline"
                    onClick={() => window.print()}
                    className="h-11 rounded-xl font-semibold print:hidden"
                >
                    <Printer />
                    {t('Print')}
                </Button>
            }
        >
            <style>{PRINT_CSS}</style>
            <PrintHeading title={t('Full details of the day')} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(date) => dailyRoute.url({ query: { date } })}
                />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <SettledCard
                    title={t('Driver settlement')}
                    state={settlements.driver}
                    href={driverSettlement.url({ query: { date: nav.date } })}
                />
                <SettledCard
                    title={t('Account settlement')}
                    state={settlements.account}
                    href={accountSettlement.url({ query: { date: nav.date } })}
                />
            </div>

            <Tiles
                items={[
                    {
                        label: t('Delivered'),
                        value: formatRupees(day.sales),
                        hint: t(':orders deliveries to :customers customers', {
                            orders: day.orders,
                            customers: day.customers,
                        }),
                    },
                    {
                        label: t('Received'),
                        value: formatRupees(day.received),
                        hint: t('Drivers :drivers · Accountant :accountant', {
                            drivers: formatRupees(day.at_delivery),
                            accountant: formatRupees(day.by_accountant),
                        }),
                        tone: 'good',
                    },
                    {
                        label: t('Spent'),
                        value: formatRupees(
                            day.purchases + day.expenses + day.salaries,
                        ),
                        hint: t('Purchases :purchases · Expenses :expenses', {
                            purchases: formatRupees(day.purchases),
                            expenses: formatRupees(day.expenses + day.salaries),
                        }),
                        tone: 'critical',
                    },
                    {
                        label: t('Net profit'),
                        value: formatRupees(day.net_profit),
                        hint: t('Gross profit :amount', {
                            amount: formatRupees(day.gross_profit),
                        }),
                        tone: 'brand',
                    },
                ]}
            />

            <CashSummary balance={balance} today={nav.today} />
            <MoneyAccounts
                accounts={accounts}
                total={balance.total}
                date={nav.date}
                today={nav.today}
            />

            <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-1">
                <DeliveredSection delivered={delivered} />
                <ReceivedSection received={received} driverCash={driver_cash} />
            </div>

            <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-2">
                <ProfitSection day={day} types={types} />
                <CashSection cash={cash} />
            </div>

            <CustomersSection customers={customers} />

            <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-1">
                <VendorsSection vendors={vendors} />
                <ExpensesSection expenses={expenses} salaries={salaries} />
            </div>

            <MonthSection month={month} date={nav.date} />
        </Page>
    );
}

/* ------------------------------------------------------------------ */

function SettledCard({
    title,
    state,
    href,
}: {
    title: string;
    state: SettledState;
    href: string;
}) {
    return (
        <Link
            href={href}
            className={cn(
                'flex items-center gap-3 rounded-2xl border p-4 transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                state.settled
                    ? 'border-status-good/40 bg-status-good/[0.07]'
                    : 'bg-card shadow-card',
            )}
        >
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                    state.settled
                        ? 'bg-status-good/15 text-status-good-text'
                        : 'bg-muted text-muted-foreground',
                )}
            >
                {state.settled ? (
                    <CheckCircle2 className="size-5" aria-hidden="true" />
                ) : (
                    <CircleDashed className="size-5" aria-hidden="true" />
                )}
            </span>
            <span className="min-w-0">
                <span className="block font-bold">{title}</span>
                <span className="block text-sm text-muted-foreground">
                    {state.settled
                        ? t('Settled by :name', {
                              name: state.settled_by ?? t('someone'),
                          })
                        : t('Not settled yet. Open it to settle.')}
                </span>
            </span>
        </Link>
    );
}

function TotalRow({
    label = t('Total'),
    span,
    values,
}: {
    label?: string;
    span: number;
    values: (number | null)[];
}) {
    return (
        <tfoot className="border-t-2 bg-muted/40 font-bold">
            <tr>
                <td className={td} colSpan={span}>
                    {label}
                </td>
                {values.map((v, i) => (
                    <td key={i} className={cn(td, num)}>
                        {v === null ? '' : <Money value={v} />}
                    </td>
                ))}
            </tr>
        </tfoot>
    );
}

/** The driver settlement: every delivery of the day, driver by driver. */
function DeliveredSection({ delivered }: { delivered: Props['delivered'] }) {
    const { drivers, totals } = delivered;

    return (
        <Section
            title={t('Delivered (driver settlement)')}
            description={t(
                ':sales delivered · :received taken at the door · :left left to collect',
                {
                    sales: formatRupees(totals.sales),
                    received: formatRupees(totals.received),
                    left: formatRupees(totals.outstanding),
                },
            )}
        >
            {drivers.length === 0 ? (
                <Empty>{t('No driver worked on this day.')}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Customer')}</th>
                                <th className={th}>{t('Delivered')}</th>
                                <th className={cn(th, num)}>{t('Bill')}</th>
                                <th className={cn(th, num)}>
                                    {t('Paid to driver')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Left to pay')}
                                </th>
                            </tr>
                        </thead>
                        {drivers.map((d) => (
                            <tbody
                                key={`${d.driver.id}-${d.shift}`}
                                className="divide-y border-t"
                            >
                                <tr className="bg-muted/25">
                                    <td
                                        className={cn(td, 'font-bold')}
                                        colSpan={2}
                                    >
                                        <span className="flex flex-wrap items-center gap-2">
                                            <Truck
                                                className="size-4 text-brand-orange"
                                                aria-hidden="true"
                                            />
                                            {d.driver.name}
                                            <span className="text-xs font-medium text-muted-foreground">
                                                {d.vehicle.plate_number}
                                                {d.shift > 1 &&
                                                    ` · ${t('Shift :shift', { shift: d.shift })}`}
                                            </span>
                                        </span>
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        <Money value={d.totals.sales} />
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        <Money value={d.totals.received} />
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        <Money
                                            value={d.totals.outstanding}
                                            tone="owed"
                                        />
                                    </td>
                                </tr>
                                {d.deliveries.map((o) => (
                                    <tr key={o.order_id}>
                                        <td className={td}>
                                            <span className="font-semibold">
                                                {o.customer}
                                            </span>
                                            <span className="block text-xs text-muted-foreground">
                                                {o.number}
                                                {o.area && ` · ${o.area}`}
                                            </span>
                                        </td>
                                        <td className={td}>
                                            <div className="flex flex-wrap gap-x-3 gap-y-1">
                                                {o.items.map((item, i) => (
                                                    <span
                                                        key={i}
                                                        className="flex items-center gap-1.5 whitespace-nowrap"
                                                    >
                                                        <TypeBadge
                                                            type={
                                                                item.poultry_type
                                                            }
                                                            iconOnly
                                                        />
                                                        {formatQty(
                                                            item.poultry_type,
                                                            item.quantity,
                                                        )}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={o.total} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={o.received} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money
                                                value={o.outstanding}
                                                tone="owed"
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        ))}
                        <TotalRow
                            span={2}
                            values={[
                                totals.sales,
                                totals.received,
                                totals.outstanding,
                            ]}
                        />
                    </table>
                </div>
            )}
        </Section>
    );
}

const partLabel = (part: ReceiptPart): string =>
    part.kind === 'opening'
        ? t('Old balance')
        : part.kind === 'advance'
          ? t('Advance')
          : part.kind === 'same_day'
            ? t(':number (this day)', { number: part.number ?? '' })
            : t(':number of :date', {
                  number: part.number ?? '',
                  date: part.delivery_date
                      ? formatDayShort(part.delivery_date)
                      : '',
              });

/** The account settlement's money in: every receipt, who took it, what it paid. */
function ReceivedSection({
    received,
    driverCash,
}: {
    received: Props['received'];
    driverCash: Props['driver_cash'];
}) {
    const { rows, totals } = received;

    return (
        <Section
            title={t('Received (account settlement)')}
            description={t(
                'Drivers at the door :drivers · Accountant :accountant · For this day’s deliveries :same · For earlier ones :earlier',
                {
                    drivers: formatRupees(totals.at_delivery),
                    accountant: formatRupees(totals.by_accountant),
                    same: formatRupees(totals.for_same_day),
                    earlier: formatRupees(totals.for_earlier),
                },
            )}
        >
            {rows.length === 0 ? (
                <Empty>{t('No money was received on this day.')}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Customer')}</th>
                                <th className={th}>{t('Paid for')}</th>
                                <th className={th}>{t('Taken by')}</th>
                                <th className={cn(th, num)}>{t('Amount')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {rows.map((r) => (
                                <tr key={r.receipt}>
                                    <td className={td}>
                                        <span className="font-semibold">
                                            {r.customer.name}
                                        </span>
                                        <span className="block text-xs text-muted-foreground">
                                            {r.method_label}
                                            {r.customer.area &&
                                                ` · ${r.customer.area}`}
                                        </span>
                                    </td>
                                    <td className={td}>
                                        <ul className="grid gap-0.5 text-xs">
                                            {r.for.map((p, i) => (
                                                <li
                                                    key={i}
                                                    className={cn(
                                                        'whitespace-nowrap',
                                                        p.kind === 'same_day'
                                                            ? 'text-foreground'
                                                            : 'text-muted-foreground',
                                                    )}
                                                >
                                                    {partLabel(p)} ·{' '}
                                                    {formatRupees(p.amount)}
                                                </li>
                                            ))}
                                        </ul>
                                    </td>
                                    <td className={td}>
                                        <span className="flex flex-wrap items-center gap-1.5">
                                            {r.source === 'delivery' ? (
                                                <Pill tone="info" icon={Truck}>
                                                    {r.taken_by ?? t('Driver')}
                                                </Pill>
                                            ) : (
                                                <Pill
                                                    tone="good"
                                                    icon={UserRound}
                                                >
                                                    {r.taken_by ??
                                                        t('Accountant')}
                                                </Pill>
                                            )}
                                            {r.waiting && (
                                                <Pill
                                                    tone="warning"
                                                    icon={Hourglass}
                                                >
                                                    {t('Waiting to clear')}
                                                </Pill>
                                            )}
                                        </span>
                                    </td>
                                    <td
                                        className={cn(td, num, 'font-semibold')}
                                    >
                                        {formatRupees(r.amount)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <TotalRow span={3} values={[totals.amount]} />
                    </table>
                </div>
            )}

            {driverCash.rows.length > 0 && (
                <div className="border-t px-5 py-4 sm:px-6">
                    <p className="text-xs font-bold text-muted-foreground">
                        {t('Cash the drivers handed in')}
                    </p>
                    <ul className="mt-2 grid gap-1.5 text-sm">
                        {driverCash.rows.map((d) => (
                            <li
                                key={d.driver_id ?? 'office'}
                                className="flex flex-wrap items-center justify-between gap-2"
                            >
                                <span className="font-semibold">
                                    {d.name ?? t('Delivered from the office')}
                                </span>
                                <span className="flex items-center gap-3 tabular-nums">
                                    {t('Cash taken :cash', {
                                        cash: formatRupees(d.cash),
                                    })}
                                    {d.handed_over === null ? (
                                        <span className="text-muted-foreground">
                                            {t('Not settled yet')}
                                        </span>
                                    ) : (
                                        <>
                                            <span>
                                                {t('Handed in :amount', {
                                                    amount: formatRupees(
                                                        d.handed_over,
                                                    ),
                                                })}
                                            </span>
                                            <Money
                                                value={d.difference ?? 0}
                                                tone="diff"
                                            />
                                        </>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </Section>
    );
}

function Line({
    label,
    children,
    strong = false,
}: {
    label: string;
    children: ReactNode;
    strong?: boolean;
}) {
    return (
        <div
            className={cn(
                'flex items-center justify-between gap-3 py-1.5',
                strong && 'border-t pt-2.5 text-base font-bold',
            )}
        >
            <dt className={cn(!strong && 'text-muted-foreground')}>{label}</dt>
            <dd className="tabular-nums">{children}</dd>
        </div>
    );
}

function ProfitSection({ day, types }: { day: DayRow; types: TypeRow[] }) {
    return (
        <Section
            title={t('Profit')}
            description={t(
                'What was delivered, less everything bought from vendors on the day.',
            )}
        >
            {types.length > 0 && (
                <div className="overflow-x-auto border-b">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Type')}</th>
                                <th className={cn(th, num)}>{t('Sold')}</th>
                                <th className={cn(th, num)}>
                                    {t('Sell rate')}
                                </th>
                                <th className={cn(th, num)}>{t('Bought')}</th>
                                <th className={cn(th, num)}>{t('Buy rate')}</th>
                                <th className={cn(th, num)}>{t('Profit')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {types.map((type) => (
                                <tr key={type.poultry_type}>
                                    <td className={td}>
                                        <TypeBadge type={type.poultry_type} />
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
                                        {type.sell_rate === null
                                            ? '—'
                                            : formatTradeRate(
                                                  type.poultry_type,
                                                  type.sell_rate,
                                              )}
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
                                        {type.buy_rate === null
                                            ? '—'
                                            : formatTradeRate(
                                                  type.poultry_type,
                                                  type.buy_rate,
                                              )}
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        <Money
                                            value={type.profit}
                                            tone="diff"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <dl className="px-5 py-4 text-sm sm:px-6">
                <Line label={t('Sales (delivered)')}>
                    {formatRupees(day.sales)}
                </Line>
                <Line label={t('Vendor cost (bought this day)')}>
                    − {formatRupees(day.purchases)}
                </Line>
                <Line label={t('Gross profit')} strong>
                    <Money value={day.gross_profit} tone="diff" />
                </Line>
                <Line label={t('Expenses')}>
                    − {formatRupees(day.expenses)}
                </Line>
                <Line label={t('Driver salaries')}>
                    − {formatRupees(day.salaries)}
                </Line>
                <Line label={t('Net profit')} strong>
                    <Money value={day.net_profit} tone="diff" />
                </Line>
            </dl>
        </Section>
    );
}

function CashSection({ cash }: { cash: Props['cash'] }) {
    return (
        <Section
            title={t('Money in and out')}
            description={t(
                'Everything paid in and out on the day, by cash and by bank or mobile.',
            )}
        >
            <dl className="px-5 py-4 text-sm sm:px-6">
                <p className="flex items-center gap-1.5 pb-1 text-xs font-bold text-status-good-text">
                    <ArrowDownLeft className="size-4" aria-hidden="true" />
                    {t('In')}
                </p>
                <Line label={t('Cash from customers')}>
                    {formatRupees(cash.in.cash)}
                </Line>
                <Line label={t('Bank, mobile and cheques')}>
                    {formatRupees(cash.in.other)}
                </Line>
                <p className="flex items-center gap-1.5 pt-3 pb-1 text-xs font-bold text-status-critical-text">
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                    {t('Out')}
                </p>
                <Line label={t('Paid to vendors')}>
                    {formatRupees(
                        cash.out.vendors_cash + cash.out.vendors_other,
                    )}
                </Line>
                <Line label={t('Expenses paid')}>
                    {formatRupees(cash.out.expenses)}
                </Line>
                <Line label={t('Driver salaries paid')}>
                    {formatRupees(cash.out.salaries)}
                </Line>
                <Line label={t('Cash in hand from the day')} strong>
                    <Money value={cash.net_cash} tone="diff" />
                </Line>
                <Line label={t('All money, net')}>
                    <Money value={cash.net_all} tone="diff" />
                </Line>
            </dl>
        </Section>
    );
}

function CustomersSection({ customers }: { customers: Props['customers'] }) {
    return (
        <Section
            title={t('Customers')}
            description={t(
                'Each customer delivered to or paid on the day: receivable before, billed, paid to the driver, paid to the accountant, and receivable at the end of the day. Total receivable from all customers: :amount.',
                { amount: formatRupees(customers.owed_all) },
            )}
        >
            {customers.rows.length === 0 ? (
                <Empty>
                    {t('No deliveries or payments from customers this day.')}
                </Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Customer')}</th>
                                <th className={cn(th, num)}>
                                    {t('Receivable before')}
                                </th>
                                <th className={cn(th, num)}>{t('Billed')}</th>
                                <th className={cn(th, num)}>
                                    {t('Paid to driver')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Paid to accountant')}
                                </th>
                                <th className={cn(th, num)}>
                                    {t('Receivable at day end')}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {customers.rows.map((c) => (
                                <tr key={c.customer_id}>
                                    <td className={td}>
                                        <span className="font-semibold">
                                            {c.name}
                                        </span>
                                        {c.area && (
                                            <span className="block text-xs text-muted-foreground">
                                                {c.area}
                                            </span>
                                        )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={c.opening} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={c.billed} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={c.received_at_delivery} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={c.received_later} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={c.closing} tone="owed" />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <TotalRow
                            span={1}
                            values={[
                                customers.totals.opening,
                                customers.totals.billed,
                                customers.totals.received_at_delivery,
                                customers.totals.received_later,
                                customers.totals.closing,
                            ]}
                        />
                    </table>
                </div>
            )}
        </Section>
    );
}

function VendorsSection({ vendors }: { vendors: Props['vendors'] }) {
    return (
        <Section
            title={t('Vendors')}
            description={t(
                'Bought and paid on the day. Total payable to all vendors: :amount.',
                { amount: formatRupees(vendors.owed_all) },
            )}
        >
            {vendors.rows.length === 0 ? (
                <Empty>
                    {t('Nothing bought from or paid to vendors this day.')}
                </Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Vendor')}</th>
                                <th className={cn(th, num)}>
                                    {t('Bought for')}
                                </th>
                                <th className={cn(th, num)}>{t('Paid')}</th>
                                <th className={cn(th, num)}>
                                    {t('Still payable')}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {vendors.rows.map((v) => (
                                <tr key={v.vendor_id}>
                                    <td className={td}>
                                        <span className="font-semibold">
                                            {v.name}
                                        </span>
                                        <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                                            {v.quantities.map((q) => (
                                                <span key={q.poultry_type}>
                                                    {formatQty(
                                                        q.poultry_type,
                                                        q.quantity,
                                                    )}
                                                </span>
                                            ))}
                                        </span>
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={v.bought} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={v.paid} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={v.closing} tone="owed" />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <TotalRow
                            span={1}
                            values={[
                                vendors.totals.bought,
                                vendors.totals.paid,
                                vendors.totals.closing,
                            ]}
                        />
                    </table>
                </div>
            )}
        </Section>
    );
}

function ExpensesSection({
    expenses,
    salaries,
}: {
    expenses: Props['expenses'];
    salaries: Props['salaries'];
}) {
    const rows: ExpenseLine[] = [...expenses.rows, ...salaries.rows];

    return (
        <Section
            title={t('Expenses and driver salaries')}
            description={t('Expenses :expenses · Salaries :salaries', {
                expenses: formatRupees(expenses.totals.amount),
                salaries: formatRupees(salaries.totals.amount),
            })}
        >
            {rows.length === 0 ? (
                <Empty>{t('No expenses on this day.')}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Expense')}</th>
                                <th className={cn(th, num)}>{t('Amount')}</th>
                                <th className={cn(th, num)}>{t('Paid')}</th>
                                <th className={th}>{t('Status')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {rows.map((e) => (
                                <tr key={e.id}>
                                    <td className={td}>
                                        <span className="font-semibold">
                                            {e.name}
                                        </span>
                                        {(e.driver || e.reason) && (
                                            <span className="block text-xs text-muted-foreground">
                                                {e.driver ?? e.reason}
                                            </span>
                                        )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={e.amount} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={e.paid} />
                                    </td>
                                    <td className={td}>
                                        <ExpenseStatusPill status={e.status} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <TotalRow
                            span={1}
                            values={[
                                expenses.totals.amount + salaries.totals.amount,
                                expenses.totals.paid + salaries.totals.paid,
                                null,
                            ]}
                        />
                    </table>
                </div>
            )}
        </Section>
    );
}

/** Every day of the month: open one to see it in full above. */
function MonthSection({
    month,
    date,
}: {
    month: Props['month'];
    date: string;
}) {
    const rows = [...month.rows].reverse();
    const tick = (done: boolean, label: string) =>
        done ? (
            <CheckCircle2
                className="size-4 text-status-good-text"
                aria-label={label}
            />
        ) : (
            <CircleDashed
                className="size-4 text-muted-foreground/60"
                aria-label={t('Not settled')}
            />
        );
    const byHand = (
        <span className="block text-xs font-medium text-muted-foreground">
            {t('Set by hand')}
        </span>
    );

    return (
        <Section
            title={t('Day by day: :month', {
                month: monthName.format(new Date(`${month.from}T00:00:00`)),
            })}
            description={t(
                'Delivered and received each day, with profit. Pick a day to see it in full. D = driver settlement, A = account settlement.',
            )}
        >
            <div className="overflow-x-auto">
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t('Day')}</th>
                            <th className={cn(th, num)}>{t('Deliveries')}</th>
                            <th className={cn(th, num)}>{t('Delivered')}</th>
                            <th className={cn(th, num)}>
                                {t('Paid to driver')}
                            </th>
                            <th className={cn(th, num)}>
                                {t('Paid to accountant')}
                            </th>
                            <th className={cn(th, num)}>{t('Purchases')}</th>
                            <th className={cn(th, num)}>{t('Expenses')}</th>
                            <th className={cn(th, num)}>{t('Gross profit')}</th>
                            <th className={cn(th, num)}>{t('Net profit')}</th>
                            <th className={cn(th, num)}>
                                {t('Paid to vendors')}
                            </th>
                            <th className={cn(th, num)}>
                                {t('Previous cash')}
                            </th>
                            <th className={cn(th, num)}>
                                {t('Cash of the day')}
                            </th>
                            <th className={cn(th, num)}>{t('Total cash')}</th>
                            <th className={cn(th, num)}>{t('Still unpaid')}</th>
                            <th className={th}>{t('D / A')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {rows.map((r) => (
                            <tr
                                key={r.date}
                                className={cn(
                                    r.date === date &&
                                        'bg-primary/[0.06] font-semibold',
                                )}
                            >
                                <td className={cn(td, 'whitespace-nowrap')}>
                                    <Link
                                        href={dailyRoute.url({
                                            query: { date: r.date },
                                        })}
                                        preserveScroll
                                        className="rounded font-semibold hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                                    >
                                        {formatDayMedium(r.date)}
                                    </Link>
                                </td>
                                <td className={cn(td, num)}>{r.orders}</td>
                                <td className={cn(td, num)}>
                                    <Money value={r.sales} />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.at_delivery} />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.by_accountant} />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.purchases} />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.expenses + r.salaries} />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.gross_profit} tone="diff" />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.net_profit} tone="diff" />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.paid_vendors} />
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.previous_cash} />
                                    {r.cash_set.includes('previous') && byHand}
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.today_cash} tone="diff" />
                                    {r.cash_set.includes('today') && byHand}
                                </td>
                                <td className={cn(td, num, 'font-bold')}>
                                    <Money value={r.total_cash} />
                                    {r.cash_set.includes('total') && byHand}
                                </td>
                                <td className={cn(td, num)}>
                                    <Money value={r.unpaid} tone="owed" />
                                </td>
                                <td className={td}>
                                    <span className="flex items-center gap-1">
                                        {tick(
                                            r.driver_settled,
                                            t('Driver settlement settled'),
                                        )}
                                        {tick(
                                            r.account_settled,
                                            t('Account settlement settled'),
                                        )}
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="border-t-2 bg-muted/40 font-bold">
                        <tr>
                            <td className={td}>{t('Month')}</td>
                            <td className={cn(td, num)}>
                                {month.totals.orders}
                            </td>
                            {[
                                month.totals.sales,
                                month.totals.at_delivery,
                                month.totals.by_accountant,
                                month.totals.purchases,
                                month.totals.expenses + month.totals.salaries,
                            ].map((v, i) => (
                                <td key={i} className={cn(td, num)}>
                                    <Money value={v} />
                                </td>
                            ))}
                            <td className={cn(td, num)}>
                                <Money
                                    value={month.totals.gross_profit}
                                    tone="diff"
                                />
                            </td>
                            <td className={cn(td, num)}>
                                <Money
                                    value={month.totals.net_profit}
                                    tone="diff"
                                />
                            </td>
                            <td className={cn(td, num)}>
                                <Money value={month.totals.paid_vendors} />
                            </td>
                            <td className={cn(td, num)}>
                                <Money value={month.balance.previous} />
                            </td>
                            <td className={cn(td, num)}>
                                <Money
                                    value={month.balance.today}
                                    tone="diff"
                                />
                            </td>
                            <td className={cn(td, num)}>
                                <Money value={month.balance.total} />
                            </td>
                            <td className={cn(td, num)}>
                                <Money
                                    value={month.totals.unpaid}
                                    tone="owed"
                                />
                            </td>
                            <td className={td} />
                        </tr>
                    </tfoot>
                </table>
            </div>
        </Section>
    );
}
