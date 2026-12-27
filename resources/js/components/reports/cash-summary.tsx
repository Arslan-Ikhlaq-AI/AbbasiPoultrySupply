import { Equal, Minus, Pencil, Plus, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import CashController from '@/actions/App/Http/Controllers/CashController';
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

/** An amount a person set instead of the calculated one. */
type SetAmount = {
    /** manual: typed in. cash: cash in hand when the accounts were settled. */
    source: 'manual' | 'cash';
    amount: number;
    note: string | null;
    by: string | null;
    at: string | null;
};

type CashAmounts = { previous: number; today: number; total: number };

/** App\Services\CashService::day */
export type DayCash = CashAmounts & {
    date: string;
    received: number;
    paid_vendors: number;
    expenses: number;
    salaries: number;
    /** What each amount is when nobody types it in. */
    calculated: CashAmounts;
    set: Record<keyof CashAmounts, SetAmount | null>;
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

/** Who set an amount, and what it would have been. */
function setHint(set: SetAmount, calculated: number): string {
    return [
        set.source === 'cash'
            ? t('Cash in hand when settled')
            : t('Set by :name', { name: set.by ?? t('someone') }),
        t('Calculated: :amount', { amount: formatRupees(calculated) }),
        set.source === 'manual' && set.note,
    ]
        .filter(Boolean)
        .join(' · ');
}

/**
 * Previous cash + the cash of the day = total cash, for one day, with the money
 * that came in and went out. The total goes to the next day as its previous
 * cash. Each of the three amounts can be typed in by hand.
 */
export function CashSummary({
    balance,
    today,
}: {
    balance: DayCash;
    today: string;
}) {
    const [editing, setEditing] = useState(false);
    const { date, previous, total, calculated, set } = balance;
    const isToday = date === today;
    const todayLabel = isToday ? t("Today's cash") : t('Cash of the day');
    const anySet = Boolean(set.previous || set.today || set.total);

    return (
        <Section
            title={t('Cash')}
            description={t(
                'Money received less money paid out. The total cash goes to the next day as its previous cash.',
            )}
            action={
                <Button
                    variant="outline"
                    onClick={() => setEditing(true)}
                    className="h-10 rounded-xl font-semibold print:hidden"
                >
                    <Pencil />
                    {t('Type in cash')}
                </Button>
            }
        >
            <Sum>
                <Figure
                    label={t('Previous cash')}
                    hint={
                        set.previous
                            ? setHint(set.previous, calculated.previous)
                            : t('From the day before')
                    }
                >
                    {formatRupees(previous)}
                </Figure>
                <Plus className={signClass} aria-hidden="true" />
                <Figure
                    label={todayLabel}
                    hint={
                        set.today
                            ? setHint(set.today, calculated.today)
                            : t('Received less paid out')
                    }
                >
                    <Money value={balance.today} tone="diff" />
                </Figure>
                <Equal className={signClass} aria-hidden="true" />
                <Figure
                    label={t('Total cash')}
                    hint={
                        set.total
                            ? setHint(set.total, calculated.total)
                            : isToday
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

            <dl className="grid gap-x-8 gap-y-2 border-t px-5 py-4 text-sm sm:grid-cols-2 sm:px-6">
                <Movement
                    label={t('Received from customers')}
                    value={balance.received}
                    into
                />
                <Movement
                    label={t('Paid to vendors')}
                    value={balance.paid_vendors}
                />
                <Movement label={t('Expenses paid')} value={balance.expenses} />
                <Movement label={t('Salaries paid')} value={balance.salaries} />
            </dl>

            <CashDialog
                open={editing}
                onOpenChange={setEditing}
                balance={balance}
                todayLabel={todayLabel}
            />

            {anySet && (
                <div className="border-t px-5 py-3 sm:px-6 print:hidden">
                    <PostButton
                        action={CashController.store.form()}
                        data={{ date, previous: '', today: '', total: '' }}
                        variant="ghost"
                        className="h-9 rounded-lg text-sm font-semibold"
                    >
                        <Undo2 />
                        {t('Use the calculated cash')}
                    </PostButton>
                </div>
            )}
        </Section>
    );
}

function Movement({
    label,
    value,
    into = false,
}: {
    label: string;
    value: number;
    into?: boolean;
}) {
    const Sign = into ? Plus : Minus;

    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-muted-foreground">
                <Sign className="size-3.5 shrink-0" aria-hidden="true" />
                {label}
            </dt>
            <dd className="font-semibold tabular-nums">
                {formatRupees(value)}
            </dd>
        </div>
    );
}

/** Type in any of the three amounts; an empty one is calculated. */
function CashDialog({
    open,
    onOpenChange,
    balance,
    todayLabel,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    balance: DayCash;
    todayLabel: string;
}) {
    const { date } = balance;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            formKey={date}
            title={t('Type in cash')}
            description={t(
                'For :date. Leave a box empty to use the calculated amount. The days after it are counted from the total cash.',
                { date: formatDayLong(date) },
            )}
            action={CashController.store.form()}
        >
            {(errors) => (
                <CashFields
                    balance={balance}
                    todayLabel={todayLabel}
                    errors={errors}
                />
            )}
        </FormDialog>
    );
}

/** Its own component, so it starts from the saved amounts each time the pop-up opens. */
function CashFields({
    balance,
    todayLabel,
    errors,
}: {
    balance: DayCash;
    todayLabel: string;
    errors: Record<string, string>;
}) {
    const { date, calculated, set } = balance;
    const [typed, setTyped] = useState({
        previous: set.previous ? String(set.previous.amount) : '',
        today: set.today ? String(set.today.amount) : '',
        total: set.total ? String(set.total.amount) : '',
    });

    const amount = (key: 'previous' | 'today') =>
        typed[key] === '' ? calculated[key] : Number(typed[key]) || 0;
    const placeholders: CashAmounts = {
        previous: calculated.previous,
        today: calculated.today,
        // Follows the other two while they are typed.
        total: Math.round((amount('previous') + amount('today')) * 100) / 100,
    };
    const labels = {
        previous: t('Previous cash'),
        today: todayLabel,
        total: t('Total cash'),
    };

    return (
        <>
            <input type="hidden" name="date" value={date} />
            {(['previous', 'today', 'total'] as const).map((key) => (
                <Field
                    key={key}
                    label={labels[key]}
                    htmlFor={`cash-${key}`}
                    error={errors[key]}
                    optional
                    hint={t('Calculated: :amount', {
                        amount: formatRupees(placeholders[key]),
                    })}
                >
                    <div className="relative">
                        <RupeePrefix />
                        <Input
                            id={`cash-${key}`}
                            name={key}
                            type="number"
                            step="any"
                            value={typed[key]}
                            placeholder={String(placeholders[key])}
                            onChange={(e) =>
                                setTyped({
                                    ...typed,
                                    [key]: e.target.value,
                                })
                            }
                            className={moneyInputClass}
                        />
                    </div>
                </Field>
            ))}
            <Field
                label={t('Note')}
                htmlFor="cash-note"
                error={errors.note ?? errors.date}
                optional
            >
                <Textarea
                    id="cash-note"
                    name="note"
                    rows={2}
                    maxLength={1000}
                    defaultValue={
                        Object.values(set).find(
                            (s) => s?.source === 'manual' && s.note,
                        )?.note ?? ''
                    }
                />
            </Field>
        </>
    );
}

/** App\Services\DaySummaryService::days()['balance'] */
export type RangeBalance = {
    previous: number;
    today: number;
    /** What people changed by hand on top of the money that moved. */
    adjusted: number;
    total: number;
};

/** The same for several days together. */
export function RangeCash({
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
            title={t('Cash')}
            description={t(
                'Money received less money paid out. The total cash goes to the next day as its previous cash.',
            )}
        >
            <Sum>
                <Figure
                    label={t('Previous cash')}
                    hint={t('Before :date', { date: formatDayMedium(from) })}
                >
                    {formatRupees(balance.previous)}
                </Figure>
                <Plus className={signClass} aria-hidden="true" />
                <Figure
                    label={t('Cash of these days')}
                    hint={t('Received less paid out')}
                >
                    <Money value={balance.today} tone="diff" />
                </Figure>
                {balance.adjusted !== 0 && (
                    <>
                        <Plus className={signClass} aria-hidden="true" />
                        <Figure
                            label={t('Changed by hand')}
                            hint={t('Cash typed in')}
                        >
                            <Money value={balance.adjusted} tone="diff" />
                        </Figure>
                    </>
                )}
                <Equal className={signClass} aria-hidden="true" />
                <Figure
                    label={t('Total cash')}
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
