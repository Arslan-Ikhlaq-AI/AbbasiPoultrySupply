import { Download, Pencil, Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import CashController from '@/actions/App/Http/Controllers/CashController';
import {
    DateNav,
    Field,
    FormDialog,
    moneyInputClass,
    Page,
    RupeePrefix,
} from '@/components/app';
import { PRINT_CSS } from '@/components/reports/print-css';
import {
    Empty,
    PrintHeading,
    Section,
} from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayLong, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { payments as paymentsRoute, paymentsPdf } from '@/routes/reports';
import type { DateNavProps } from '@/types/app';

/** App\Services\CashService::report */
type Report = {
    customers: {
        id: number;
        name: string;
        area: string | null;
        amount: number;
    }[];
    received: number;
    previous: number;
    /** Set when a person typed the previous cash in. */
    previous_set: { amount: number } | null;
    previous_calculated: number;
    total: number;
    expenses: { name: string; amount: number }[];
    expenses_total: number;
    after_expenses: number;
    vendors: { id: number; name: string; amount: number }[];
    /** What a person changed by hand on top of the lines. */
    adjusted: number;
    remaining: number;
};

/** The sheet is tall and narrow, so it prints upright. */
const PORTRAIT_CSS = '@media print { @page { size: A4 portrait; } }';

/**
 * The money of one day, as it is written on paper: what each customer paid on
 * the left; previous cash, expenses, vendors and what remains on the right.
 */
export default function PaymentsReport({
    report,
    ...nav
}: DateNavProps & { report: Report }) {
    const [editing, setEditing] = useState(false);

    return (
        <Page
            eyebrow={t('Reports')}
            title={t('Payments report')}
            description={t(
                'What came in from customers on the day, whichever day the delivery was, what was spent and what the vendors were paid.',
            )}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button asChild className="h-11 rounded-xl font-semibold">
                        <a
                            href={paymentsPdf.url({
                                query: { date: nav.date },
                            })}
                            download
                        >
                            <Download />
                            {t('Download PDF')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl font-semibold"
                    >
                        <Printer />
                        {t('Print')}
                    </Button>
                </div>
            }
        >
            <style>{PRINT_CSS + PORTRAIT_CSS}</style>
            <PrintHeading title={t('Payments')} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(date) => paymentsRoute.url({ query: { date } })}
                />
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-2 print:grid-cols-2 print:gap-4">
                <Section
                    title={t('Received')}
                    className="print:break-inside-auto"
                >
                    {report.customers.length === 0 ? (
                        <Empty>{t('No money received on this day')}</Empty>
                    ) : (
                        <table className="w-full text-sm">
                            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                                <tr>
                                    <th className={cell}>{t('Customer')}</th>
                                    <th className={cn(cell, 'text-end')}>
                                        {t('Received')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {report.customers.map((c) => (
                                    <tr key={c.id}>
                                        <td className={cell}>
                                            <span className="font-medium">
                                                {c.name}
                                            </span>
                                            {c.area && (
                                                <span className="ms-2 text-xs text-muted-foreground">
                                                    {c.area}
                                                </span>
                                            )}
                                        </td>
                                        <td className={cn(cell, amountClass)}>
                                            {formatRupees(c.amount)}
                                        </td>
                                    </tr>
                                ))}
                                <tr className="border-t-2 text-base font-bold">
                                    <td className={cell}>{t('Total')}</td>
                                    <td className={cn(cell, amountClass)}>
                                        {formatRupees(report.received)}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    )}
                </Section>

                <Section title={t('Cash')}>
                    <dl className="px-5 py-3 text-sm sm:px-6">
                        <Line
                            label={
                                nav.date === nav.today
                                    ? t('Today total cash')
                                    : t('Total received')
                            }
                            value={report.received}
                        />
                        <Line
                            label={
                                <>
                                    {t('Previous cash')}
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => setEditing(true)}
                                        aria-label={t('Change previous cash')}
                                        title={t('Change previous cash')}
                                        className="ms-1 -my-2 size-9 rounded-lg print:hidden"
                                    >
                                        <Pencil />
                                    </Button>
                                </>
                            }
                            value={report.previous}
                        />
                        <Line
                            label={t('Total cash')}
                            value={report.total}
                            strong
                        />
                        <Line
                            label={t('Expenses')}
                            hint={report.expenses
                                .map(
                                    (e) =>
                                        `${e.name} ${formatRupees(e.amount)}`,
                                )
                                .join(' · ')}
                            value={report.expenses_total}
                        />
                        <Line
                            label={t('Remaining')}
                            value={report.after_expenses}
                            strong
                        />
                        {report.vendors.map((v) => (
                            <Line
                                key={v.id}
                                label={t('Payment :name', { name: v.name })}
                                value={v.amount}
                            />
                        ))}
                        {report.vendors.length === 0 && (
                            <Line
                                label={t('No vendor was paid on this day')}
                                value={0}
                            />
                        )}
                        {report.adjusted !== 0 && (
                            <Line
                                label={t('Changed by hand')}
                                value={report.adjusted}
                            />
                        )}
                        <Line
                            label={t('Remaining')}
                            value={report.remaining}
                            strong
                            last
                        />
                    </dl>
                </Section>
            </div>

            <FormDialog
                open={editing}
                onOpenChange={setEditing}
                formKey={nav.date}
                title={t('Change previous cash')}
                description={t(
                    'For :date. Leave the box empty to use what remained the day before.',
                    { date: formatDayLong(nav.date) },
                )}
                action={CashController.store.form()}
            >
                {(errors) => (
                    <>
                        <input type="hidden" name="date" value={nav.date} />
                        <Field
                            label={t('Previous cash')}
                            htmlFor="previous-cash"
                            error={errors.previous ?? errors.date}
                            optional
                            hint={t('Calculated: :amount', {
                                amount: formatRupees(
                                    report.previous_calculated,
                                ),
                            })}
                        >
                            <div className="relative">
                                <RupeePrefix />
                                <Input
                                    id="previous-cash"
                                    name="previous"
                                    type="number"
                                    step="any"
                                    defaultValue={
                                        report.previous_set?.amount ?? ''
                                    }
                                    placeholder={String(
                                        report.previous_calculated,
                                    )}
                                    className={moneyInputClass}
                                />
                            </div>
                        </Field>
                    </>
                )}
            </FormDialog>
        </Page>
    );
}

const cell = 'px-5 py-2.5 text-start sm:px-6 print:px-3 print:py-1.5';
const amountClass = 'text-end tabular-nums whitespace-nowrap';

/** One line of the sum. A strong one is a result, with a rule above it. */
function Line({
    label,
    hint,
    value,
    strong = false,
    last = false,
}: {
    label: ReactNode;
    hint?: string;
    value: number;
    strong?: boolean;
    last?: boolean;
}) {
    return (
        <div
            className={cn(
                'flex items-start justify-between gap-4 py-2.5',
                strong && 'border-t text-base font-bold',
                last && 'border-b-2',
            )}
        >
            <dt className="min-w-0">
                <span className="flex items-center">{label}</span>
                {hint && (
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                        {hint}
                    </span>
                )}
            </dt>
            <dd
                className={cn(
                    amountClass,
                    value < 0 && 'text-status-critical-text',
                )}
            >
                {formatRupees(value)}
            </dd>
        </div>
    );
}
