import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ReportColumn, Statement } from './types';

const line = 'border-[#14245c] dark:border-blue-200/50';
const cell = cn('border px-2.5 py-2.5 text-center align-middle', line);
const head = cn(
    cell,
    'bg-[#eef1f8] font-bold whitespace-nowrap dark:bg-white/5',
);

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
        <article className="rounded-2xl border bg-card p-4 text-[#14245c] tabular-nums shadow-card sm:p-8 dark:text-blue-100 print:border-0 print:p-0 print:shadow-none">
            <h2
                className={cn(
                    'mx-auto w-fit border-b-2 px-3 pb-2 text-center text-2xl font-bold sm:text-3xl',
                    line,
                )}
            >
                {t('Customer report')}
            </h2>
            <p className="mt-6 text-xl font-bold">
                {t('Customer')}: {name}
            </p>

            <div className="mt-4 overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-sm print:text-[9px]">
                    <thead>
                        <tr>
                            {columns.map((c) => (
                                <th key={c.key} scope="col" className={head}>
                                    {t(c.label)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {statement.opening !== 0 && (
                            <tr>
                                <td className={cell} colSpan={before}>
                                    {t('Previous balance')}
                                </td>
                                {rest.map((c) => (
                                    <td key={c.key} className={cell}>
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
                                                    'font-semibold whitespace-nowrap',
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
                                <td className={cell} colSpan={columns.length}>
                                    {t(
                                        'Nothing in these days with these filters.',
                                    )}
                                </td>
                            </tr>
                        )}
                        <tr className="font-bold">
                            <td className={cell} colSpan={before}>
                                {t('Total')}
                            </td>
                            {rest.map((c) => (
                                <td key={c.key} className={cell}>
                                    {c.key in totals &&
                                        formatNumber(totals[c.key])}
                                </td>
                            ))}
                        </tr>
                    </tbody>
                </table>
            </div>

            {narrowed && (
                <p className="mt-3 text-sm">
                    {t(
                        'Some rows or amounts are left out by the filters. The balance is always the whole account.',
                    )}
                </p>
            )}
            {statement.closing < 0 && (
                <p className="mt-3 text-sm">
                    {t('A minus amount means the customer paid in advance.')}
                </p>
            )}
        </article>
    );
}
