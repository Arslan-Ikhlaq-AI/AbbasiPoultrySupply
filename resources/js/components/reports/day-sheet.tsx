import type { ReactNode } from 'react';
import { MaundKgHeading } from '@/components/app/maund-kg';
import { Section } from '@/components/settlements/settlement-ui';
import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import { POULTRY, POULTRY_TYPES, UNIT_HEADING } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/** App\Services\DaySheetService::day(). Quantities come as text, ready to show. */
export type DaySheetData = {
    date: string;
    is_empty: boolean;
    sale_rates: { type: PoultryType; rate: number }[];
    vehicles: string[];
    bought: Record<
        PoultryType,
        { suppliers: string[]; weight: string; amount: number } | null
    >;
    customers: {
        id: number;
        name: string;
        quantities: Record<PoultryType, string | null>;
        amount: number;
    }[];
    loss: { quantities: Record<PoultryType, string | null>; amount: number };
    expenses: { id: number; name: string; amount: number }[];
    totals: {
        sale: number;
        purchase: number;
        gross_profit: number;
        expense: number;
        net_profit: number;
    };
};

const cell = 'px-4 py-2.5 sm:px-5 print:px-3 print:py-1';
const middle = cn(cell, 'text-center');
const end = cn(cell, 'text-end whitespace-nowrap');
const headRow = 'border-b bg-muted/50 text-xs text-muted-foreground';

/** One day in full. The PDF shows the same: views/pdf/day-sheets.blade.php. */
export function DaySheet({ sheet }: { sheet: DaySheetData }) {
    const { bought, customers, loss, expenses, totals } = sheet;
    const net = totals.net_profit;

    return (
        <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 tabular-nums print:block print:space-y-4">
            <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.6fr] print:grid-cols-[1fr_1.6fr] print:gap-4">
                <Section title={t('Day by day summary')}>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 px-5 py-4 text-sm sm:px-6">
                        <Info label={t('Date')}>
                            {sheet.date.split('-').reverse().join('-')}
                        </Info>
                        <Info label={t('Sale rate')}>
                            {sheet.sale_rates.length === 0
                                ? '-'
                                : sheet.sale_rates.map((r) => (
                                      <span key={r.type} className="block">
                                          {sheet.sale_rates.length > 1 &&
                                              `${POULTRY[r.type].label} `}
                                          {formatNumber(r.rate)}
                                      </span>
                                  ))}
                        </Info>
                        <Info label={t('Vehicle')}>
                            {sheet.vehicles.join(', ') || '-'}
                        </Info>
                    </dl>
                </Section>

                <Section title={t('Purchases')}>
                    <div className="overflow-x-auto print:overflow-visible">
                        <table className="w-full text-sm">
                            <thead className={headRow}>
                                <tr>
                                    <th className={cell} />
                                    <TypeHeads />
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                <tr>
                                    <RowHead>{t('Supplier')}</RowHead>
                                    {POULTRY_TYPES.map((p) => (
                                        <td key={p.value} className={middle}>
                                            {bought[p.value]?.suppliers.map(
                                                (name) => (
                                                    <span
                                                        key={name}
                                                        className="block"
                                                    >
                                                        {name}
                                                    </span>
                                                ),
                                            )}
                                        </td>
                                    ))}
                                </tr>
                                <tr>
                                    <RowHead>{t('Weight')}</RowHead>
                                    {POULTRY_TYPES.map((p) => (
                                        <td key={p.value} className={middle}>
                                            <Quantity>
                                                {bought[p.value]?.weight}
                                            </Quantity>
                                        </td>
                                    ))}
                                </tr>
                                <tr>
                                    <RowHead>{t('Amount')}</RowHead>
                                    {POULTRY_TYPES.map((p) => {
                                        const row = bought[p.value];

                                        return (
                                            <td
                                                key={p.value}
                                                className={middle}
                                            >
                                                {row &&
                                                    formatNumber(row.amount)}
                                            </td>
                                        );
                                    })}
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </Section>
            </div>

            <Section title={t('Customers')} className="print:break-inside-auto">
                <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full text-sm">
                        <thead className={headRow}>
                            <tr>
                                <th className={cn(cell, 'w-[38%] text-start')}>
                                    {t('Customer')}
                                </th>
                                <TypeHeads />
                                <th className={end}>{t('Amount')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {customers.map((c) => (
                                <tr
                                    key={c.id}
                                    className="print:break-inside-avoid"
                                >
                                    <td className={cn(cell, 'font-medium')}>
                                        {c.name}
                                    </td>
                                    {POULTRY_TYPES.map((p) => (
                                        <td key={p.value} className={middle}>
                                            <Quantity>
                                                {c.quantities[p.value]}
                                            </Quantity>
                                        </td>
                                    ))}
                                    <td className={cn(end, 'font-semibold')}>
                                        {formatNumber(c.amount)}
                                    </td>
                                </tr>
                            ))}
                            {customers.length === 0 && (
                                <tr>
                                    <td
                                        className={cn(
                                            middle,
                                            'py-6 text-muted-foreground',
                                        )}
                                        colSpan={5}
                                    >
                                        {t(
                                            'Nothing was delivered on this day.',
                                        )}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                        {/* A row group on paper, so it is not repeated on every page */}
                        <tfoot className="border-t-2 bg-muted/40 font-bold print:table-row-group">
                            <tr>
                                <td className={cell}>{t('Loss')}</td>
                                {POULTRY_TYPES.map((p) => (
                                    <td key={p.value} className={middle}>
                                        <Quantity>
                                            {loss.quantities[p.value]}
                                        </Quantity>
                                    </td>
                                ))}
                                <td className={end}>
                                    {loss.amount > 0 &&
                                        formatNumber(loss.amount)}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </Section>

            <div className="grid items-start gap-6 md:grid-cols-2 print:break-inside-avoid print:grid-cols-2 print:gap-4">
                <Section title={t('Expenses')}>
                    <dl className="px-5 py-3 text-sm sm:px-6">
                        {expenses.map((e) => (
                            <Sum key={e.id} label={e.name} value={e.amount} />
                        ))}
                        <Sum label={t('Total')} value={totals.expense} strong />
                    </dl>
                </Section>

                <Section title={t('Profit / Loss')}>
                    <dl className="px-5 py-3 text-sm sm:px-6">
                        <Sum label={t('Total sale')} value={totals.sale} />
                        <Sum
                            label={t('Total purchase')}
                            value={totals.purchase}
                        />
                        <Sum
                            label={t('Gross profit')}
                            value={totals.gross_profit}
                        />
                        <Sum label={t('Expense')} value={totals.expense} />
                    </dl>
                    <p
                        className={cn(
                            'flex justify-between gap-4 border-t-2 px-5 py-4 text-lg font-bold sm:px-6 print:py-2',
                            net > 0 &&
                                'bg-status-good/[0.07] text-status-good-text',
                            net < 0 &&
                                'bg-status-critical/[0.07] text-status-critical-text',
                        )}
                    >
                        <span>
                            {net > 0
                                ? t('Profit')
                                : net < 0
                                  ? t('Loss')
                                  : t('Profit / Loss')}
                        </span>
                        <span>{formatNumber(Math.abs(net))}</span>
                    </p>
                </Section>
            </div>
        </div>
    );
}

/** Broiler in maund / kg, breeder in kg, layer in pieces: the unit is said here, not on every line. */
function TypeHeads() {
    return POULTRY_TYPES.map((p) => (
        <th key={p.value} className={middle}>
            <span className="inline-flex items-center gap-1.5 text-foreground">
                <span
                    className={cn('size-2 rounded-full', p.dot)}
                    aria-hidden="true"
                />
                {p.label}
            </span>
            <span className="block font-medium">
                {p.tradeUnit === 'maund' ? (
                    <MaundKgHeading type={p.value} className="text-xs" />
                ) : (
                    UNIT_HEADING[p.tradeUnit]
                )}
            </span>
        </th>
    ));
}

/** "10 / 400" on one line, maund on the left in Urdu too. */
function Quantity({ children }: { children?: string | null }) {
    return (
        <span dir="ltr" className="whitespace-nowrap">
            {children}
        </span>
    );
}

function RowHead({ children }: { children: ReactNode }) {
    return (
        <th
            scope="row"
            className={cn(
                cell,
                'text-start text-xs font-semibold text-muted-foreground',
            )}
        >
            {children}
        </th>
    );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold">{children}</dd>
        </>
    );
}

function Sum({
    label,
    value,
    strong = false,
}: {
    label: string;
    value: number;
    strong?: boolean;
}) {
    return (
        <div
            className={cn(
                'flex justify-between gap-4 py-2 print:py-1',
                strong && 'border-t pt-3 text-base font-bold',
            )}
        >
            <dt className={cn(!strong && 'text-muted-foreground')}>{label}</dt>
            <dd>{formatNumber(value)}</dd>
        </div>
    );
}
