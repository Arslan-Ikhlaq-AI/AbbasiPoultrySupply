import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import SettlementController from '@/actions/App/Http/Controllers/SettlementController';
import {
    DateNav,
    Field,
    FormDialog,
    moneyInputClass,
    Pill,
    Page,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { ExpenseStatusPill } from '@/components/expenses/expense-status';
import { PRINT_CSS } from '@/components/reports/print-css';
import { CashSummary } from '@/components/reports/cash-summary';
import type { DayCash } from '@/components/reports/cash-summary';
import {
    Empty,
    Money,
    num,
    PrintHeading,
    Section,
    SettlementBar,
    tableClass,
    td,
    th,
    theadClass,
    Tiles,
} from '@/components/settlements/settlement-ui';
import type {
    AccountReport,
    ExpenseLine,
    Settlement,
    SettlementPageProps,
} from '@/components/settlements/types';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { accounts as accountsRoute } from '@/routes/settlements';

type Props = SettlementPageProps<AccountReport> & { balance: DayCash };

/**
 * Account settlement for one day: vendors, customers, the drivers' takings,
 * expenses and salaries, and the cash that came in and went out.
 */
export default function AccountSettlement({
    report,
    settlement,
    changed,
    balance,
    ...nav
}: Props) {
    const [settling, setSettling] = useState(false);
    const { vendors, customers, drivers, expenses, salaries, cash, result } =
        report;
    const settled = settlement?.settled ?? false;
    const counted = settled ? settlement?.cash_counted : null;

    return (
        <Page
            eyebrow={t('Settlement')}
            title={t('Account settlement')}
            description={t(
                'Everything that came in and went out of the business on the day.',
            )}
        >
            <style>{PRINT_CSS}</style>
            <PrintHeading title={t('Account settlement')} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(date) => accountsRoute.url({ query: { date } })}
                />
            </div>

            <SettlementBar
                kind="account"
                date={nav.date}
                settlement={settlement}
                changed={changed}
                canSettle
                nothingMessage=""
                onSettle={() => setSettling(true)}
            />

            <Tiles
                items={[
                    {
                        label: t('Money in'),
                        value: formatRupees(cash.in_total),
                        hint: t('Cash :amount', {
                            amount: formatRupees(cash.in.cash),
                        }),
                        tone: 'good',
                    },
                    {
                        label: t('Money out'),
                        value: formatRupees(cash.out_total),
                        hint: t('Vendors, expenses and salaries'),
                        tone: 'critical',
                    },
                    {
                        label: t('Cash in hand from the day'),
                        value: formatRupees(cash.net_cash),
                        hint:
                            counted != null
                                ? t('Counted :amount', {
                                      amount: formatRupees(counted),
                                  })
                                : t('Cash in less cash out'),
                        tone: 'brand',
                    },
                    {
                        label: t('Sales less costs (rough)'),
                        value: formatRupees(result.margin),
                        hint: t('Sales − purchases − expenses'),
                    },
                ]}
            />

            <CashSummary balance={balance} today={nav.today} />

            <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-2">
                <CashFlow report={report} counted={counted ?? null} />
                <Standing report={report} />
            </div>

            <Section
                title={t('Vendors')}
                description={t(
                    'What we bought from each vendor, what we paid them, and what is still payable.',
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
                                    <th className={th}>{t('Bought')}</th>
                                    <th className={cn(th, num)}>
                                        {t('Payable before')}
                                    </th>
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
                                        <td className={cn(td, 'font-semibold')}>
                                            {v.name}
                                        </td>
                                        <td className={td}>
                                            <div className="flex flex-wrap gap-1.5">
                                                {v.quantities.length === 0
                                                    ? '—'
                                                    : v.quantities.map((q) => (
                                                          <span
                                                              key={
                                                                  q.poultry_type
                                                              }
                                                              className="flex items-center gap-1.5 whitespace-nowrap"
                                                          >
                                                              <TypeBadge
                                                                  type={
                                                                      q.poultry_type
                                                                  }
                                                                  iconOnly
                                                              />
                                                              {formatQty(
                                                                  q.poultry_type,
                                                                  q.quantity,
                                                              )}
                                                          </span>
                                                      ))}
                                            </div>
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={v.opening} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={v.bought} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={v.paid} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money
                                                value={v.closing}
                                                tone="owed"
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <TotalRow
                                span={2}
                                values={[
                                    vendors.totals.opening,
                                    vendors.totals.bought,
                                    vendors.totals.paid,
                                    vendors.totals.closing,
                                ]}
                            />
                        </table>
                    </div>
                )}
            </Section>

            <Section
                title={t('Customers')}
                description={t(
                    'What each customer was billed this day, what they paid, and what is still receivable.',
                )}
            >
                {customers.rows.length === 0 ? (
                    <Empty>
                        {t(
                            'No deliveries or payments from customers this day.',
                        )}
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
                                    <th className={cn(th, num)}>
                                        {t('Billed')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Paid to driver')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Paid to office')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Still receivable')}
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
                                            <Money
                                                value={c.received_at_delivery}
                                            />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={c.received_later} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money
                                                value={c.closing}
                                                tone="owed"
                                            />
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

            <Section
                title={t('Drivers')}
                description={
                    drivers.settled
                        ? t(
                              'Money the drivers took from customers, and the cash they handed in.',
                          )
                        : t(
                              'Money the drivers took from customers. Cash handed in shows once the driver settlement is settled.',
                          )
                }
            >
                {drivers.rows.length === 0 ? (
                    <Empty>{t('No money taken by drivers this day.')}</Empty>
                ) : (
                    <div className="overflow-x-auto">
                        <table className={tableClass}>
                            <thead className={theadClass}>
                                <tr>
                                    <th className={th}>{t('Driver')}</th>
                                    <th className={cn(th, num)}>
                                        {t('Received')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('In cash')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Bank / mobile')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Cash handed in')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Difference')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {drivers.rows.map((d) => (
                                    <tr key={d.driver_id ?? 'office'}>
                                        <td className={cn(td, 'font-semibold')}>
                                            {d.name ?? t('Office (no driver)')}
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={d.received} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={d.cash} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            <Money value={d.other} />
                                        </td>
                                        <td className={cn(td, num)}>
                                            {d.handed_over === null ? (
                                                <Pill tone="muted">
                                                    {t('Not settled')}
                                                </Pill>
                                            ) : (
                                                <Money value={d.handed_over} />
                                            )}
                                        </td>
                                        <td className={cn(td, num)}>
                                            {d.difference === null ? (
                                                '—'
                                            ) : (
                                                <Money
                                                    value={d.difference}
                                                    tone="diff"
                                                />
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <TotalRow
                                span={1}
                                values={[
                                    drivers.totals.received,
                                    drivers.totals.cash,
                                    drivers.totals.other,
                                ]}
                                trailing={2}
                            />
                        </table>
                    </div>
                )}
            </Section>

            <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-1">
                <ExpenseTable
                    title={t('Expenses')}
                    description={t('Diesel, labour, rent and the like.')}
                    empty={t('No expenses this day.')}
                    block={expenses}
                />
                <ExpenseTable
                    title={t('Driver salaries')}
                    description={t(
                        'Salaries, wages and advances given to drivers. Add them as an expense and pick the driver.',
                    )}
                    empty={t('No salaries given this day.')}
                    block={salaries}
                    showDriver
                />
            </div>

            <SettleDialog
                key={nav.date}
                open={settling}
                onOpenChange={setSettling}
                date={nav.date}
                expected={cash.net_cash}
                total={balance.total}
                settlement={settlement}
            />
        </Page>
    );
}

function TotalRow({
    span,
    values,
    trailing = 0,
}: {
    span: number;
    values: number[];
    trailing?: number;
}) {
    return (
        <tfoot className="border-t font-bold">
            <tr>
                <td className={td} colSpan={span}>
                    {t('Total')}
                </td>
                {values.map((v, i) => (
                    <td key={i} className={cn(td, num)}>
                        {formatRupees(v)}
                    </td>
                ))}
                {trailing > 0 && <td className={td} colSpan={trailing} />}
            </tr>
        </tfoot>
    );
}

function FlowLine({
    label,
    value,
    strong,
    children,
}: {
    label: string;
    value: number;
    strong?: boolean;
    children?: ReactNode;
}) {
    return (
        <div
            className={cn(
                'flex items-baseline justify-between gap-3 px-5 py-2.5 sm:px-6',
                strong && 'bg-muted/60 font-bold',
            )}
        >
            <dt className={strong ? '' : 'text-muted-foreground'}>
                {label}
                {children}
            </dt>
            <dd className="text-end tabular-nums">{formatRupees(value)}</dd>
        </div>
    );
}

/** Money in and money out, line by line. */
function CashFlow({
    report,
    counted,
}: {
    report: AccountReport;
    counted: number | null;
}) {
    const { cash } = report;

    return (
        <Section
            title={t('Money in and out')}
            description={t('All the money that moved on the day.')}
        >
            <dl className="divide-y text-sm">
                <p className="flex items-center gap-2 px-5 pt-3 pb-1 text-xs font-bold text-status-good-text sm:px-6">
                    <ArrowDownLeft className="size-4" aria-hidden="true" />
                    {t('Came in')}
                </p>
                <FlowLine
                    label={t('From customers in cash')}
                    value={cash.in.cash}
                />
                <FlowLine
                    label={t('From customers by bank / mobile / cheque')}
                    value={cash.in.other}
                />
                <FlowLine label={t('Total in')} value={cash.in_total} strong />

                <p className="flex items-center gap-2 px-5 pt-3 pb-1 text-xs font-bold text-status-critical-text sm:px-6">
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                    {t('Went out')}
                </p>
                <FlowLine
                    label={t('Paid to vendors in cash')}
                    value={cash.out.vendors_cash}
                />
                <FlowLine
                    label={t('Paid to vendors by bank / mobile / cheque')}
                    value={cash.out.vendors_other}
                />
                <FlowLine
                    label={t('Expenses paid')}
                    value={cash.out.expenses}
                />
                <FlowLine
                    label={t('Salaries paid')}
                    value={cash.out.salaries}
                />
                <FlowLine
                    label={t('Total out')}
                    value={cash.out_total}
                    strong
                />

                {(cash.expenses_other ?? 0) > 0 && (
                    <FlowLine
                        label={t('Expenses and salaries not paid in cash')}
                        value={cash.expenses_other ?? 0}
                    />
                )}
                {(cash.moved_out ?? 0) > 0 && (
                    <FlowLine
                        label={t('Cash moved to bank')}
                        value={cash.moved_out ?? 0}
                    />
                )}
                {(cash.moved_in ?? 0) > 0 && (
                    <FlowLine
                        label={t('Moved into cash')}
                        value={cash.moved_in ?? 0}
                    />
                )}
                <FlowLine
                    label={t('Cash in hand from the day')}
                    value={cash.net_cash}
                    strong
                />
                {counted !== null && (
                    <div className="flex items-baseline justify-between gap-3 px-5 py-2.5 font-bold sm:px-6">
                        <dt>{t('Cash counted when settled')}</dt>
                        <dd className="text-end">
                            {formatRupees(counted)}{' '}
                            <Money
                                value={
                                    Math.round(
                                        (counted - cash.net_cash) * 100,
                                    ) / 100
                                }
                                tone="diff"
                                className="text-xs"
                            />
                        </dd>
                    </div>
                )}
            </dl>
        </Section>
    );
}

/** Sales and costs, and who owes whom at the end of the day. */
function Standing({ report }: { report: AccountReport }) {
    const { result, vendors, customers, expenses, salaries } = report;

    return (
        <Section
            title={t('The day in short')}
            description={t(
                'Sales and costs, and what is receivable and payable at the end of the day.',
            )}
        >
            <dl className="divide-y text-sm">
                <FlowLine
                    label={t('Sold to customers (billed)')}
                    value={result.sales}
                />
                <FlowLine
                    label={t('Bought from vendors')}
                    value={result.purchases}
                />
                <FlowLine
                    label={t('Expenses and salaries')}
                    value={result.expenses}
                />
                <FlowLine
                    label={t('Sales less costs (rough)')}
                    value={result.margin}
                    strong
                />
                <FlowLine
                    label={t('Payable to vendors (all, end of day)')}
                    value={vendors.owed_all}
                />
                <FlowLine
                    label={t('Receivable from customers (all, end of day)')}
                    value={customers.owed_all}
                />
                <FlowLine
                    label={t('Expenses and salaries still to pay (this day)')}
                    value={
                        expenses.totals.remaining + salaries.totals.remaining
                    }
                />
            </dl>
        </Section>
    );
}

function ExpenseTable({
    title,
    description,
    empty,
    block,
    showDriver = false,
}: {
    title: string;
    description: string;
    empty: string;
    block: { rows: ExpenseLine[]; totals: Record<string, number> };
    showDriver?: boolean;
}) {
    return (
        <Section title={title} description={description}>
            {block.rows.length === 0 ? (
                <Empty>{empty}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>
                                    {showDriver ? t('Driver') : t('Expense')}
                                </th>
                                <th className={cn(th, num)}>{t('Amount')}</th>
                                <th className={cn(th, num)}>{t('Paid')}</th>
                                <th className={cn(th, num)}>
                                    {t('Still to pay')}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {block.rows.map((e) => (
                                <tr key={e.id}>
                                    <td className={td}>
                                        <span className="flex flex-wrap items-center gap-2 font-semibold">
                                            {showDriver ? e.driver : e.name}
                                            <ExpenseStatusPill
                                                status={e.status}
                                            />
                                        </span>
                                        {(showDriver || e.reason) && (
                                            <span className="block text-xs text-muted-foreground">
                                                {showDriver
                                                    ? [e.name, e.reason]
                                                          .filter(Boolean)
                                                          .join(' · ')
                                                    : e.reason}
                                            </span>
                                        )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {formatRupees(e.amount)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={e.paid} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money
                                            value={e.remaining}
                                            tone="owed"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <TotalRow
                            span={1}
                            values={[
                                block.totals.amount,
                                block.totals.paid,
                                block.totals.remaining,
                            ]}
                        />
                    </table>
                </div>
            )}
        </Section>
    );
}

function SettleDialog({
    open,
    onOpenChange,
    date,
    expected,
    total,
    settlement,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    date: string;
    expected: number;
    /** Total cash at the end of the day. */
    total: number;
    settlement: Settlement | null;
}) {
    const [counted, setCounted] = useState(
        settlement?.cash_counted != null ? String(settlement.cash_counted) : '',
    );
    const [carry, setCarry] = useState<'total' | 'cash'>(
        settlement?.carry_amount != null ? 'cash' : 'total',
    );
    const diff = counted === '' ? null : (Number(counted) || 0) - expected;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Settle the accounts for the day')}
            description={t(
                'The figures are saved as they are now. Count the cash if you like, so any difference is on record.',
            )}
            action={SettlementController.settle.form('account')}
            submitLabel={t('Settle this day')}
        >
            {(errors) => (
                <>
                    <input type="hidden" name="date" value={date} />

                    <p className="rounded-xl bg-muted px-4 py-3 text-sm">
                        {t('Cash in hand from the day should be :amount.', {
                            amount: formatRupees(expected),
                        })}
                    </p>

                    <Field
                        label={t('Cash counted')}
                        htmlFor="cash-counted"
                        error={errors.cash_counted}
                        optional
                        hint={
                            diff === null ? undefined : (
                                <>
                                    {t('Difference')}:{' '}
                                    <Money value={diff} tone="diff" />
                                </>
                            )
                        }
                    >
                        <div className="relative">
                            <RupeePrefix />
                            <Input
                                id="cash-counted"
                                name="cash_counted"
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={counted}
                                onChange={(e) => setCounted(e.target.value)}
                                className={moneyInputClass}
                            />
                        </div>
                    </Field>

                    <fieldset className="grid gap-2">
                        <legend className="mb-2 text-sm font-semibold">
                            {t('The next day starts with')}
                        </legend>
                        <CarryOption
                            value="total"
                            checked={carry === 'total'}
                            onSelect={() => setCarry('total')}
                            title={t('Total cash: :amount', {
                                amount: formatRupees(total),
                            })}
                        />
                        <CarryOption
                            value="cash"
                            checked={carry === 'cash'}
                            onSelect={() => setCarry('cash')}
                            title={t('The cash in hand')}
                            hint={t(
                                'Everything is settled: the next day starts from the cash you have now.',
                            )}
                        />
                    </fieldset>

                    {carry === 'cash' && (
                        <Field
                            label={t('Cash in hand now')}
                            htmlFor="carry-amount"
                            error={errors.carry_amount}
                            hint={t(
                                'All the cash you have, also from the days before.',
                            )}
                        >
                            <div className="relative">
                                <RupeePrefix />
                                <Input
                                    id="carry-amount"
                                    name="carry_amount"
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="any"
                                    required
                                    defaultValue={
                                        settlement?.carry_amount ?? undefined
                                    }
                                    className={moneyInputClass}
                                />
                            </div>
                        </Field>
                    )}

                    <Field
                        label={t('Note')}
                        htmlFor="account-note"
                        error={errors.note}
                        optional
                    >
                        <Textarea
                            id="account-note"
                            name="note"
                            rows={2}
                            maxLength={1000}
                            defaultValue={settlement?.note ?? ''}
                        />
                    </Field>
                </>
            )}
        </FormDialog>
    );
}

/** One of the two amounts the next day can start with. */
function CarryOption({
    value,
    checked,
    onSelect,
    title,
    hint,
}: {
    value: 'total' | 'cash';
    checked: boolean;
    onSelect: () => void;
    title: string;
    hint?: string;
}) {
    return (
        <label
            className={cn(
                'flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm',
                checked && 'border-primary bg-primary/[0.05]',
            )}
        >
            <input
                type="radio"
                name="carry"
                value={value}
                checked={checked}
                onChange={onSelect}
                className="mt-0.5 size-4 accent-primary"
            />
            <span>
                <span className="block font-semibold">{title}</span>
                {hint && (
                    <span className="block text-xs text-muted-foreground">
                        {hint}
                    </span>
                )}
            </span>
        </label>
    );
}

AccountSettlement.layout = {
    breadcrumbs: [{ title: t('Account settlement'), href: accountsRoute() }],
};
