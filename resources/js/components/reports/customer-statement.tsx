import { Section } from '@/components/settlements/settlement-ui';
import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ReportColumn, Statement } from './types';

const cell = 'px-3 py-2.5 align-top print:px-1.5 print:py-1';
const head = cn(cell, 'font-semibold whitespace-nowrap');

/** Figures stand under each other at the end of the column; words at the start. */
const FIGURES = [
    'weight',
    'rate',
    'discount',
    'dead',
    'item_amount',
    'amount',
    'payment',
    'balance',
];
const side = (key: string) =>
    FIGURES.includes(key) ? 'text-end whitespace-nowrap' : 'text-start';

/** These may be long, so they wrap; the others keep one line per item. */
const WRAPS = ['driver', 'note', 'taken_by', 'method'];

/**
 * One row per day: what they got, what it came to, what they paid and what
 * they then owed. The PDF is the same: views/pdf/customer-statement.blade.php.
 */
export function CustomerStatement({
    statement,
    columns,
    name,
    narrowed,
}: {
    statement: Statement;
    /** Only the columns to show. */
    columns: ReportColumn[];
    name: string;
    /** Some rows or amounts are left out by the filters. */
    narrowed: boolean;
}) {
    // Everything before the first amount is one wide cell in the total rows.
    const before = columns.findIndex((c) => c.key === 'amount');
    const rest = columns.slice(before);
    const totals: Record<string, number> = {
        amount: statement.amount,
        payment: statement.payment,
        balance: statement.closing,
    };

    return (
        <Section
            title={`${t('Customer')}: ${name}`}
            className="tabular-nums print:overflow-visible print:break-inside-auto print:border-0"
        >
            <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full text-sm print:text-[9px]">
                    <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                        <tr>
                            {columns.map((c) => (
                                <th
                                    key={c.key}
                                    scope="col"
                                    className={cn(head, side(c.key))}
                                >
                                    {t(c.label)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {statement.opening !== 0 && (
                            <tr>
                                <td className={cell} colSpan={before}>
                                    {t('Previous balance')}
                                </td>
                                {rest.map((c) => (
                                    <td
                                        key={c.key}
                                        className={cn(cell, side(c.key))}
                                    >
                                        {c.key === 'balance' &&
                                            formatNumber(statement.opening)}
                                    </td>
                                ))}
                            </tr>
                        )}
                        {statement.rows.map((row) => (
                            <tr
                                key={row.date}
                                className="print:break-inside-avoid"
                            >
                                {columns.map(({ key }) => {
                                    if (key === 'date') {
                                        return (
                                            <td
                                                key={key}
                                                className={cn(
                                                    cell,
                                                    'whitespace-nowrap',
                                                )}
                                            >
                                                {row.date
                                                    .split('-')
                                                    .reverse()
                                                    .join('-')}
                                            </td>
                                        );
                                    }

                                    if (
                                        key === 'amount' ||
                                        key === 'payment' ||
                                        key === 'balance'
                                    ) {
                                        const value = row[key];

                                        return (
                                            <td
                                                key={key}
                                                className={cn(
                                                    cell,
                                                    side(key),
                                                    'font-semibold',
                                                )}
                                            >
                                                {value !== null &&
                                                    formatNumber(value)}
                                            </td>
                                        );
                                    }

                                    return (
                                        <td
                                            key={key}
                                            className={cn(
                                                cell,
                                                side(key),
                                                WRAPS.includes(key)
                                                    ? 'min-w-28'
                                                    : 'whitespace-nowrap',
                                            )}
                                        >
                                            {row.lines[key]?.map((text, i) => (
                                                <span key={i} className="block">
                                                    {text}
                                                </span>
                                            ))}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                        {statement.rows.length === 0 && (
                            <tr>
                                <td
                                    className={cn(
                                        cell,
                                        'py-6 text-center text-muted-foreground',
                                    )}
                                    colSpan={columns.length}
                                >
                                    {t(
                                        'Nothing in these days with these filters.',
                                    )}
                                </td>
                            </tr>
                        )}
                        <tr className="border-t-2 bg-muted/40 font-bold">
                            <td className={cell} colSpan={before}>
                                {t('Total')}
                            </td>
                            {rest.map((c) => (
                                <td
                                    key={c.key}
                                    className={cn(cell, side(c.key))}
                                >
                                    {c.key in totals &&
                                        formatNumber(totals[c.key])}
                                </td>
                            ))}
                        </tr>
                    </tbody>
                </table>
            </div>

            {narrowed && (
                <p className="border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">
                    {t(
                        'Some rows or amounts are left out by the filters. The balance is always the whole account.',
                    )}
                </p>
            )}
            {statement.closing < 0 && (
                <p className="border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">
                    {t('A minus amount means the customer paid in advance.')}
                </p>
            )}
        </Section>
    );
}
