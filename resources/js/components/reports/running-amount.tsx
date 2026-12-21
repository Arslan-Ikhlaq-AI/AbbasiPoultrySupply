import { Equal, Pencil, Plus, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import PreviousAmountController from '@/actions/App/Http/Controllers/PreviousAmountController';
import {
    Field,
    FormDialog,
    moneyInputClass,
    PostButton,
    RupeePrefix,
} from '@/components/app';
import { Money, Section } from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDayLong, formatDayMedium, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** The previous amount of a day, when a person set it. */
type SetAmount = {
    /** manual: typed in. cash: cash in hand when the day before was settled. */
    source: 'manual' | 'cash';
    amount: number;
    note: string | null;
    by: string | null;
    at: string | null;
};

/** App\Services\DaySummaryService::balance */
export type DayBalance = {
    date: string;
    previous: number;
    profit: number;
    total: number;
    /** null: carried over from the day before. */
    set: SetAmount | null;
    /** What the next day starts with, when that is not simply the total. */
    next: SetAmount | null;
};

function Figure({
    label,
    hint,
    strong = false,
    children,
}: {
    label: string;
    hint?: ReactNode;
    strong?: boolean;
    children: ReactNode;
}) {
    return (
        <div
            className={cn(
                'min-w-0 flex-1 rounded-xl border p-4',
                strong && 'border-primary/30 bg-primary/[0.05]',
            )}
        >
            <dt className="text-xs font-semibold text-muted-foreground">
                {label}
            </dt>
            <dd
                className={cn(
                    'mt-1 font-bold tabular-nums',
                    strong ? 'text-2xl' : 'text-xl',
                )}
            >
                {children}
            </dd>
            {hint && (
                <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
            )}
        </div>
    );
}

const signClass =
    'mx-auto size-5 shrink-0 self-center text-muted-foreground print:mx-0';

/** Two or more figures on one line with + and = between them. */
function Sum({ children }: { children: ReactNode }) {
    return (
        <dl className="flex flex-col gap-2 p-5 sm:flex-row sm:p-6 print:flex-row">
            {children}
        </dl>
    );
}

/**
 * Previous amount + profit of the day = total amount, for one day. The total
 * goes to the next day as its previous amount, which can be typed in here.
 */
export function RunningAmount({
    balance,
    today,
}: {
    balance: DayBalance;
    today: string;
}) {
    const [editing, setEditing] = useState(false);
    const { date, previous, profit, total, set, next } = balance;
    const isToday = date === today;

    return (
        <Section
            title={t('Previous amount and profit')}
            description={
                next
                    ? next.source === 'cash'
                        ? t(
                              'Settled with cash in hand: the next day starts with :amount.',
                              { amount: formatRupees(next.amount) },
                          )
                        : t('The next day starts with :amount, set by hand.', {
                              amount: formatRupees(next.amount),
                          })
                    : t(
                          'The total amount goes to the next day as its previous amount.',
                      )
            }
            action={
                <Button
                    variant="outline"
                    onClick={() => setEditing(true)}
                    className="h-10 rounded-xl font-semibold print:hidden"
                >
                    <Pencil />
                    {t('Change previous amount')}
                </Button>
            }
        >
            <Sum>
                <Figure
                    label={t('Previous amount')}
                    hint={
                        set === null
                            ? t('From the day before')
                            : [
                                  set.source === 'cash'
                                      ? t('Cash in hand from the day before')
                                      : t('Set by :name', {
                                            name: set.by ?? t('someone'),
                                        }),
                                  set.source === 'manual' && set.note,
                              ]
                                  .filter(Boolean)
                                  .join(' · ')
                    }
                >
                    {formatRupees(previous)}
                </Figure>
                <Plus className={signClass} aria-hidden="true" />
                <Figure
                    label={isToday ? t('Profit today') : t('Profit of the day')}
                    hint={t('After purchases, expenses and salaries')}
                >
                    <Money value={profit} tone="diff" />
                </Figure>
                <Equal className={signClass} aria-hidden="true" />
                <Figure
                    label={t('Total amount')}
                    hint={
                        isToday
                            ? t('What we have now')
                            : t('At the end of :date', {
                                  date: formatDayMedium(date),
                              })
                    }
                    strong
                >
                    {formatRupees(total)}
                </Figure>
            </Sum>

            <FormDialog
                open={editing}
                onOpenChange={setEditing}
                formKey={date}
                title={t('Previous amount')}
                description={t(
                    'What you already had at the start of :date. This day and the days after it are counted from this amount.',
                    { date: formatDayLong(date) },
                )}
                action={PreviousAmountController.store.form()}
            >
                {(errors) => (
                    <>
                        <input type="hidden" name="date" value={date} />
                        <Field
                            label={t('Previous amount')}
                            htmlFor="previous-amount"
                            error={errors.amount ?? errors.date}
                            hint={t('For a loss, put a minus (-) in front.')}
                        >
                            <div className="relative">
                                <RupeePrefix />
                                <Input
                                    id="previous-amount"
                                    name="amount"
                                    type="number"
                                    step="any"
                                    required
                                    defaultValue={previous}
                                    className={moneyInputClass}
                                />
                            </div>
                        </Field>
                        <Field
                            label={t('Note')}
                            htmlFor="previous-note"
                            error={errors.note}
                            optional
                        >
                            <Textarea
                                id="previous-note"
                                name="note"
                                rows={2}
                                maxLength={1000}
                                defaultValue={
                                    set?.source === 'manual'
                                        ? (set.note ?? '')
                                        : ''
                                }
                            />
                        </Field>
                    </>
                )}
            </FormDialog>

            {set?.source === 'manual' && (
                <div className="border-t px-5 py-3 sm:px-6 print:hidden">
                    <PostButton
                        action={PreviousAmountController.clear.form()}
                        data={{ date }}
                        variant="ghost"
                        className="h-9 rounded-lg text-sm font-semibold"
                    >
                        <Undo2 />
                        {t('Use the amount from the day before')}
                    </PostButton>
                </div>
            )}
        </Section>
    );
}

/** App\Services\DaySummaryService::days()['balance'] */
export type RangeBalance = {
    previous: number;
    profit: number;
    /** What was changed by hand, or by cash in hand, between two days. */
    adjusted: number;
    total: number;
};

/** The same for several days together. */
export function RangeAmount({
    balance,
    from,
    to,
}: {
    balance: RangeBalance;
    from: string;
    to: string;
}) {
    return (
        <Section
            title={t('Previous amount and profit')}
            description={t(
                'Profit here is what was delivered less everything bought, expenses and salaries, as in the day by day summary. It can differ from the estimate below, which counts only the cost of what was sold.',
            )}
        >
            <Sum>
                <Figure
                    label={t('Previous amount')}
                    hint={t('Before :date', { date: formatDayMedium(from) })}
                >
                    {formatRupees(balance.previous)}
                </Figure>
                <Plus className={signClass} aria-hidden="true" />
                <Figure label={t('Profit of these days')}>
                    <Money value={balance.profit} tone="diff" />
                </Figure>
                {balance.adjusted !== 0 && (
                    <>
                        <Plus className={signClass} aria-hidden="true" />
                        <Figure
                            label={t('Changed by hand')}
                            hint={t('Previous amount or cash in hand set')}
                        >
                            <Money value={balance.adjusted} tone="diff" />
                        </Figure>
                    </>
                )}
                <Equal className={signClass} aria-hidden="true" />
                <Figure
                    label={t('Total amount')}
                    hint={t('At the end of :date', {
                        date: formatDayMedium(to),
                    })}
                    strong
                >
                    {formatRupees(balance.total)}
                </Figure>
            </Sum>
        </Section>
    );
}
