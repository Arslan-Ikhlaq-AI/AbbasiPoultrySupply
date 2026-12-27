import type { ReactNode } from 'react';
import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import { POULTRY, POULTRY_TYPES } from '@/lib/poultry';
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

const line = 'border-[#14245c] dark:border-blue-200/50';
const cell = cn('border px-2 py-2 text-center sm:px-3', line);
const head = cn(cell, 'bg-[#eef1f8] font-bold dark:bg-white/5');

/** One day on one sheet of paper. The PDF is the same: views/pdf/day-sheets.blade.php. */
export function DaySheet({ sheet }: { sheet: DaySheetData }) {
    const { bought, customers, loss, expenses, totals } = sheet;
    const net = totals.net_profit;

    return (
        <article className="mx-auto w-full max-w-4xl rounded-2xl border bg-card p-4 text-[#14245c] tabular-nums shadow-card sm:p-10 dark:text-blue-100">
            <h2
                className={cn(
                    'mx-auto w-fit border-b-2 px-3 pb-2 text-center text-2xl font-bold sm:text-3xl',
                    line,
                )}
            >
                {t('Day by day summary')}
            </h2>

            <div className="mt-7 grid items-start gap-6 md:grid-cols-[1fr_1.25fr]">
                <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3">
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

                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr>
                                <th className={head} />
                                {POULTRY_TYPES.map((p) => (
                                    <th key={p.value} className={head}>
                                        {p.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <th className={cell}>{t('Supplier')}</th>
                                {POULTRY_TYPES.map((p) => (
                                    <td key={p.value} className={cell}>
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
                                <th className={cell}>{t('Weight')}</th>
                                {POULTRY_TYPES.map((p) => (
                                    <td key={p.value} className={cell}>
                                        {bought[p.value]?.weight}
                                    </td>
                                ))}
                            </tr>
                            <tr>
                                <th className={cell}>{t('Amount')}</th>
                                {POULTRY_TYPES.map((p) => {
                                    const row = bought[p.value];

                                    return (
                                        <td key={p.value} className={cell}>
                                            {row && formatNumber(row.amount)}
                                        </td>
                                    );
                                })}
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="mt-7 overflow-x-auto">
                <table className="w-full border-collapse">
                    <thead>
                        <tr>
                            <th className={cn(head, 'w-[38%]')}>
                                {t('Customer')}
                            </th>
                            {POULTRY_TYPES.map((p) => (
                                <th key={p.value} className={head}>
                                    {p.label}
                                </th>
                            ))}
                            <th className={head}>{t('Amount')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {customers.map((c) => (
                            <tr key={c.id}>
                                <td className={cell}>{c.name}</td>
                                {POULTRY_TYPES.map((p) => (
                                    <td key={p.value} className={cell}>
                                        {c.quantities[p.value]}
                                    </td>
                                ))}
                                <td className={cell}>
                                    {formatNumber(c.amount)}
                                </td>
                            </tr>
                        ))}
                        {customers.length === 0 && (
                            <tr>
                                <td className={cell} colSpan={5}>
                                    {t('Nothing was delivered on this day.')}
                                </td>
                            </tr>
                        )}
                        <tr className="font-bold">
                            <td className={cell}>{t('Loss')}</td>
                            {POULTRY_TYPES.map((p) => (
                                <td key={p.value} className={cell}>
                                    {loss.quantities[p.value]}
                                </td>
                            ))}
                            <td className={cell}>
                                {loss.amount > 0 && formatNumber(loss.amount)}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <section className="mt-9 sm:max-w-sm">
                <h3
                    className={cn(
                        'w-fit border-b-2 pe-3 pb-1 text-xl font-bold',
                        line,
                    )}
                >
                    {t('Expenses')}:
                </h3>
                <dl className="mt-3">
                    {expenses.map((e) => (
                        <div
                            key={e.id}
                            className="flex justify-between gap-4 px-3 py-2"
                        >
                            <dt>{e.name}</dt>
                            <dd>{formatNumber(e.amount)}</dd>
                        </div>
                    ))}
                    <div
                        className={cn(
                            'flex justify-between gap-4 border-y px-3 py-2.5 text-lg font-bold',
                            line,
                        )}
                    >
                        <dt>{t('Total')}</dt>
                        <dd>{formatNumber(totals.expense)}</dd>
                    </div>
                </dl>
            </section>

            <section className="mt-9 grid items-end gap-6 sm:grid-cols-2">
                <dl className="grid grid-cols-[1fr_auto_1fr] gap-y-3">
                    <Sum label={t('Total sale')} value={totals.sale} />
                    <Sum label={t('Total purchase')} value={totals.purchase} />
                    <Sum
                        label={t('Gross profit')}
                        value={totals.gross_profit}
                    />
                    <Sum label={t('Expense')} value={totals.expense} />
                </dl>
                <p
                    className={cn(
                        'rounded-xl border-2 px-4 py-4 text-center text-lg font-bold',
                        line,
                    )}
                >
                    {t('Profit / Loss')} : {formatNumber(Math.abs(net))}{' '}
                    {net > 0 ? t('Profit') : net < 0 ? t('Loss') : ''}
                </p>
            </section>
        </article>
    );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <dt className="font-bold">{label}:</dt>
            <dd>{children}</dd>
        </>
    );
}

function Sum({ label, value }: { label: string; value: number }) {
    return (
        <>
            <dt className="font-bold">{label}</dt>
            <span aria-hidden="true">:</span>
            <dd className="text-end">{formatNumber(value)}</dd>
        </>
    );
}
