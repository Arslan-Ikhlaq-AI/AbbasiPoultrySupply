import { ArrowRight, Landmark } from 'lucide-react';
import { useState } from 'react';
import {
    Money,
    num,
    Section,
    tableClass,
    td,
    th,
    theadClass,
} from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { MoveMoneyDialog } from './move-money-dialog';
import { accountIcon } from './types';
import type { AccountKey, Accounts } from './types';

/**
 * Cash, Easypaisa, JazzCash and bank: what each had, what came in and went
 * out, what was moved to the bank and what is there now. The same table is in
 * the PDFs: views/pdf/money-accounts.blade.php.
 */
export function MoneyAccounts({
    accounts,
    total,
    date,
    today,
    canMove = false,
    className,
}: {
    accounts: Accounts;
    /** The total cash of the report above it: says so when the two differ. */
    total?: number;
    /** The day new moves are for. */
    date: string;
    today: string;
    canMove?: boolean;
    className?: string;
}) {
    const [from, setFrom] = useState<AccountKey | null>(null);
    const { rows, totals, moves, waiting } = accounts;
    const corrected = rows.some((r) => r.corrected !== 0);
    const difference =
        total === undefined
            ? 0
            : Math.round((total - totals.balance - waiting) * 100) / 100;

    return (
        <Section
            title={t('Cash and bank')}
            description={t(
                'Where the money is. Moving money to the bank does not change the total.',
            )}
            className={className}
            action={
                canMove && (
                    <Button
                        onClick={() => setFrom('cash')}
                        className="h-10 rounded-xl font-semibold print:hidden"
                    >
                        <Landmark />
                        {t('Move money to bank')}
                    </Button>
                )
            }
        >
            <div className="overflow-x-auto">
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={cn(th, 'ps-5')}>{t('Account')}</th>
                            <th className={cn(th, num)}>{t('Before')}</th>
                            <th className={cn(th, num)}>{t('Received')}</th>
                            <th className={cn(th, num)}>{t('Paid out')}</th>
                            <th className={cn(th, num)}>{t('Moved in')}</th>
                            <th className={cn(th, num)}>{t('Moved out')}</th>
                            {corrected && (
                                <th className={cn(th, num)}>
                                    {t('Changed by hand')}
                                </th>
                            )}
                            <th className={cn(th, num, 'pe-5')}>
                                {t('Balance')}
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {rows.map((r) => {
                            const Icon = accountIcon[r.account];

                            return (
                                <tr key={r.account}>
                                    <td className={cn(td, 'ps-5')}>
                                        <span className="flex items-center gap-2 font-semibold whitespace-nowrap">
                                            <Icon
                                                className="size-4 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                            {t(r.label)}
                                        </span>
                                    </td>
                                    <Amount value={r.before} />
                                    <Amount value={r.received} />
                                    <Amount value={r.paid} />
                                    <Amount value={r.moved_in} />
                                    <Amount value={r.moved_out} />
                                    {corrected && (
                                        <Amount value={r.corrected} />
                                    )}
                                    <td
                                        className={cn(
                                            td,
                                            num,
                                            'pe-5 font-bold',
                                            r.balance < 0 &&
                                                'text-status-critical-text',
                                        )}
                                    >
                                        {formatRupees(r.balance)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot className="border-t-2 font-bold">
                        <tr>
                            <td className={cn(td, 'ps-5')}>{t('Total')}</td>
                            <Amount value={totals.before} />
                            <Amount value={totals.received} />
                            <Amount value={totals.paid} />
                            <Amount value={totals.moved_in} />
                            <Amount value={totals.moved_out} />
                            {corrected && <Amount value={totals.corrected} />}
                            <td className={cn(td, num, 'pe-5')}>
                                {formatRupees(totals.balance)}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>

            {(moves.length > 0 || waiting > 0 || difference !== 0) && (
                <dl className="grid gap-2 border-t px-5 py-3 text-sm">
                    {moves.map((m) => (
                        <div
                            key={`${m.from}-${m.to}`}
                            className="flex items-center justify-between gap-3"
                        >
                            <dt className="flex items-center gap-2 font-medium">
                                {t(m.from_label)}
                                <ArrowRight
                                    className="size-4 text-muted-foreground rtl:rotate-180"
                                    aria-hidden="true"
                                />
                                {t(m.to_label)}
                            </dt>
                            <dd className="font-semibold tabular-nums">
                                {formatRupees(m.amount)}
                            </dd>
                        </div>
                    ))}
                    {waiting > 0 && (
                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">
                                {t('Waiting to clear, not in the bank yet')}
                            </dt>
                            <dd className="font-semibold tabular-nums">
                                {formatRupees(waiting)}
                            </dd>
                        </div>
                    )}
                    {difference !== 0 && (
                        <div className="flex items-start justify-between gap-3">
                            <dt className="text-muted-foreground">
                                {t(
                                    'Difference with the total cash (:amount). To fix it, set the real balance of each account on the Cash & bank page.',
                                    { amount: formatRupees(total ?? 0) },
                                )}
                            </dt>
                            <dd>
                                <Money value={difference} tone="diff" />
                            </dd>
                        </div>
                    )}
                </dl>
            )}

            {canMove && (
                <MoveMoneyDialog
                    from={from}
                    onClose={() => setFrom(null)}
                    accounts={rows}
                    date={date}
                    today={today}
                />
            )}
        </Section>
    );
}

function Amount({ value }: { value: number }) {
    return (
        <td className={cn(td, num)}>
            <Money value={value} />
        </td>
    );
}
