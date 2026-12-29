import { Form, Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowLeft,
    CalendarDays,
    Check,
    ListChecks,
    Plus,
    Receipt,
    Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import ExpenseController from '@/actions/App/Http/Controllers/ExpenseController';
import { Field, moneyInputClass, Page, RupeePrefix } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import {
    countText,
    EXPENSE_STATUS,
    EXPENSE_STATUSES,
    ExpenseStatusPill,
} from '@/components/expenses/expense-status';
import { PAY_METHODS } from '@/components/payments/methods';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { formatDayLong, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { create, edit, index as expensesIndex } from '@/routes/expenses';
import type { Expense, ExpenseStatus } from '@/types/app';

type Props = {
    /** null = adding a new expense */
    expense: Expense | null;
    /** The day whose saved expenses are listed beside the form. */
    date: string;
    today: string;
    /** Expenses already saved for `date` (without the one being edited). */
    dayExpenses: Expense[];
    /** Names used before, offered while typing. */
    suggestions: string[];
    /** For salaries and advances: who the money went to. */
    drivers: { id: number; name: string }[];
};

const inputClass = 'h-11 rounded-lg';

/** The fields from top to bottom, so a failed save can jump to the first error. */
const FIELD_ORDER = [
    'expense_date',
    'name',
    'reason',
    'driver_id',
    'amount',
    'paid_amount',
];

function focusFirstError(errors: Record<string, string>) {
    const name = FIELD_ORDER.find((field) => errors[field]);
    const input = name
        ? document.querySelector<HTMLElement>(`[name="${name}"]`)
        : null;

    input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    input?.focus({ preventScroll: true });
}

/** One page to add an expense for a day, or change one. */
export default function ExpenseForm({
    expense,
    date: listedDate,
    today,
    dayExpenses,
    suggestions,
    drivers,
}: Props) {
    const [date, setDate] = useState(expense?.date ?? listedDate);
    const [driverId, setDriverId] = useState(
        expense?.driver_id ? String(expense.driver_id) : 'none',
    );
    const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
    const [status, setStatus] = useState<ExpenseStatus>(
        expense?.status ?? 'paid',
    );
    const [paid, setPaid] = useState(
        expense?.status === 'partial' ? String(expense.paid_amount) : '',
    );

    const [method, setMethod] = useState<string>(expense?.method ?? 'cash');

    const total = Number(amount) || 0;
    const paidNow =
        status === 'paid' ? total : status === 'unpaid' ? 0 : Number(paid) || 0;
    const owed = Math.max(0, total - paidNow);

    // Show what is already saved for the newly picked day.
    const changeDate = (next: string) => {
        setDate(next);

        if (!next) {
            return;
        }

        const options = { query: { date: next } };
        router.get(
            expense ? edit.url(expense.id, options) : create.url(options),
            {},
            {
                only: ['date', 'dayExpenses'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const dayTotal = dayExpenses.reduce((sum, e) => sum + e.amount, 0);

    return (
        <Page
            eyebrow={t('Expenses')}
            title={expense ? t('Edit expense') : t('Add expense')}
            description={
                expense
                    ? t('Change the details and save.')
                    : t(
                          'Pick the day, write what the money was for, and how much of it is paid.',
                      )
            }
            actions={
                <Button
                    asChild
                    variant="outline"
                    className="h-10 rounded-xl px-4 font-semibold"
                >
                    <Link href={expensesIndex()}>
                        <ArrowLeft />
                        {t('Back to expenses')}
                    </Link>
                </Button>
            }
        >
            <Form
                {...(expense
                    ? ExpenseController.update.form(expense.id)
                    : ExpenseController.store.form())}
                options={{ preserveScroll: true }}
                onError={focusFirstError}
                className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]"
            >
                {({ processing, errors }) => (
                    <>
                        <div className="grid min-w-0 gap-6">
                            <FormCard
                                icon={Receipt}
                                title={t('The expense')}
                                description={t(
                                    'Which day it belongs to and what it was for.',
                                )}
                            >
                                <div className="grid gap-5 md:grid-cols-2">
                                    <Field
                                        label={t('Day')}
                                        htmlFor="expense-date"
                                        error={errors.expense_date}
                                        hint={date ? formatDayLong(date) : null}
                                    >
                                        <Input
                                            id="expense-date"
                                            name="expense_date"
                                            type="date"
                                            required
                                            max={today}
                                            value={date}
                                            onChange={(e) =>
                                                changeDate(e.target.value)
                                            }
                                            className={inputClass}
                                        />
                                    </Field>

                                    <Field
                                        label={t('Expense name')}
                                        htmlFor="expense-name"
                                        error={errors.name}
                                    >
                                        <Input
                                            id="expense-name"
                                            name="name"
                                            required
                                            autoFocus={!expense}
                                            maxLength={255}
                                            list="expense-name-suggestions"
                                            autoComplete="off"
                                            defaultValue={expense?.name}
                                            placeholder={t(
                                                'e.g. Diesel, Labour, Shop rent',
                                            )}
                                            className={inputClass}
                                        />
                                        <datalist id="expense-name-suggestions">
                                            {suggestions.map((s) => (
                                                <option key={s} value={s} />
                                            ))}
                                        </datalist>
                                    </Field>
                                </div>

                                <Field
                                    label={t('Reason')}
                                    htmlFor="expense-reason"
                                    error={errors.reason}
                                    optional
                                >
                                    <Textarea
                                        id="expense-reason"
                                        name="reason"
                                        rows={3}
                                        maxLength={1000}
                                        defaultValue={expense?.reason ?? ''}
                                        placeholder={t(
                                            'Why the money was spent, e.g. Diesel for the Shahzore to the Kasur farms',
                                        )}
                                        className="rounded-lg"
                                    />
                                </Field>

                                <Field
                                    label={t('Paid to a driver')}
                                    error={errors.driver_id}
                                    optional
                                    hint={t(
                                        'For a salary, daily wage or advance. It shows under salaries in the account settlement.',
                                    )}
                                >
                                    <input
                                        type="hidden"
                                        name="driver_id"
                                        value={
                                            driverId === 'none' ? '' : driverId
                                        }
                                    />
                                    <Select
                                        value={driverId}
                                        onValueChange={setDriverId}
                                    >
                                        <SelectTrigger
                                            className="h-11 w-full rounded-lg md:max-w-xs"
                                            aria-label={t('Paid to a driver')}
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                {t('Not a driver payment')}
                                            </SelectItem>
                                            {drivers.map((d) => (
                                                <SelectItem
                                                    key={d.id}
                                                    value={String(d.id)}
                                                >
                                                    {d.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </Field>
                            </FormCard>

                            <FormCard
                                icon={Wallet}
                                title={t('Money')}
                                description={t(
                                    'The full cost, and how much of it is paid.',
                                )}
                            >
                                <Field
                                    label={t('Total amount')}
                                    htmlFor="expense-amount"
                                    error={errors.amount}
                                >
                                    <div className="relative md:max-w-xs">
                                        <RupeePrefix />
                                        <Input
                                            id="expense-amount"
                                            name="amount"
                                            type="number"
                                            inputMode="decimal"
                                            required
                                            min="1"
                                            step="any"
                                            value={amount}
                                            onChange={(e) =>
                                                setAmount(e.target.value)
                                            }
                                            placeholder="0"
                                            className={cn(
                                                moneyInputClass,
                                                inputClass,
                                            )}
                                        />
                                    </div>
                                </Field>

                                <Field
                                    label={t('Is it paid?')}
                                    error={errors.status}
                                >
                                    <StatusPicker
                                        value={status}
                                        onChange={setStatus}
                                    />
                                </Field>

                                {status === 'partial' && (
                                    <Field
                                        label={t('How much is paid')}
                                        htmlFor="expense-paid"
                                        error={errors.paid_amount}
                                    >
                                        <div className="relative md:max-w-xs">
                                            <RupeePrefix />
                                            <Input
                                                id="expense-paid"
                                                name="paid_amount"
                                                type="number"
                                                inputMode="decimal"
                                                required
                                                min="1"
                                                step="any"
                                                max={
                                                    total > 0
                                                        ? total
                                                        : undefined
                                                }
                                                value={paid}
                                                onChange={(e) =>
                                                    setPaid(e.target.value)
                                                }
                                                placeholder="0"
                                                className={cn(
                                                    moneyInputClass,
                                                    inputClass,
                                                )}
                                            />
                                        </div>
                                    </Field>
                                )}

                                {/* Kept while unpaid too, so nothing is lost on a save. */}
                                <input
                                    type="hidden"
                                    name="method"
                                    value={method}
                                />
                                {status !== 'unpaid' && (
                                    <Field
                                        label={t('Paid from')}
                                        error={errors.method}
                                    >
                                        <Select
                                            value={method}
                                            onValueChange={setMethod}
                                        >
                                            <SelectTrigger
                                                className="h-11 w-full rounded-lg md:max-w-xs"
                                                aria-label={t('Paid from')}
                                            >
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {PAY_METHODS.map((m) => (
                                                    <SelectItem
                                                        key={m.value}
                                                        value={m.value}
                                                    >
                                                        {m.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </Field>
                                )}

                                <dl className="grid grid-cols-3 divide-x overflow-hidden rounded-xl bg-muted rtl:divide-x-reverse">
                                    <Sum label={t('Total')} value={total} />
                                    <Sum label={t('Paid')} value={paidNow} />
                                    <Sum
                                        label={t('Still to pay')}
                                        value={owed}
                                        strong={owed > 0}
                                    />
                                </dl>
                            </FormCard>
                        </div>

                        <DayList
                            date={listedDate}
                            today={today}
                            expenses={dayExpenses}
                            total={dayTotal}
                            editing={expense !== null}
                        />

                        {/* Floats at the bottom of the screen while the form is long. */}
                        <div className="sticky bottom-4 z-10 col-span-full flex flex-col-reverse gap-2 rounded-2xl border bg-card/90 p-3 shadow-card-hover backdrop-blur sm:flex-row sm:justify-end">
                            <Button
                                asChild
                                variant="ghost"
                                className="h-11 rounded-xl px-5"
                            >
                                <Link href={expensesIndex()}>
                                    {t('Cancel')}
                                </Link>
                            </Button>
                            {!expense && (
                                <Button
                                    type="submit"
                                    name="another"
                                    value="1"
                                    variant="outline"
                                    disabled={processing}
                                    className="h-11 rounded-xl px-5 font-semibold"
                                >
                                    <Plus />
                                    {t('Save and add another')}
                                </Button>
                            )}
                            <Button
                                type="submit"
                                disabled={processing}
                                className="h-11 rounded-xl px-6 font-semibold shadow-sm shadow-primary/25"
                            >
                                {processing ? <Spinner /> : <Check />}
                                {expense
                                    ? t('Save changes')
                                    : t('Save expense')}
                            </Button>
                        </div>
                    </>
                )}
            </Form>
        </Page>
    );
}

/** A white card for one part of the form, with an icon, a title and a line about it. */
function FormCard({
    icon: Icon,
    title,
    description,
    children,
}: {
    icon: LucideIcon;
    title: string;
    description?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Panel>
            <header className="flex items-center gap-3.5 border-b px-5 py-4 sm:px-6">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-[15px] leading-tight font-bold">
                        {title}
                    </h2>
                    {description && (
                        <p className="mt-1 text-sm text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
            </header>
            <div className="grid gap-5 px-5 py-5 sm:px-6">{children}</div>
        </Panel>
    );
}

/** Fully paid / half paid / unpaid as three cards (real radio buttons underneath). */
function StatusPicker({
    value,
    onChange,
}: {
    value: ExpenseStatus;
    onChange: (status: ExpenseStatus) => void;
}) {
    const ring: Record<ExpenseStatus, string> = {
        paid: 'border-status-good bg-status-good/[0.06] ring-1 ring-status-good',
        partial:
            'border-status-warning bg-status-warning/[0.08] ring-1 ring-status-warning',
        unpaid: 'border-status-critical bg-status-critical/[0.06] ring-1 ring-status-critical',
    };
    const chip: Record<ExpenseStatus, string> = {
        paid: 'bg-status-good text-white',
        partial: 'bg-status-warning text-black/80',
        unpaid: 'bg-status-critical text-white',
    };

    return (
        <div
            role="radiogroup"
            aria-label={t('Is it paid?')}
            className="grid gap-3 sm:grid-cols-3"
        >
            {EXPENSE_STATUSES.map((s) => {
                const info = EXPENSE_STATUS[s];
                const selected = s === value;

                return (
                    <label
                        key={s}
                        className={cn(
                            'flex cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 transition-[border-color,background-color,box-shadow] has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
                            selected
                                ? ring[s]
                                : 'hover:border-primary/40 hover:bg-muted/40',
                        )}
                    >
                        <input
                            type="radio"
                            name="status"
                            value={s}
                            checked={selected}
                            onChange={() => onChange(s)}
                            className="sr-only"
                        />
                        <span
                            className={cn(
                                'flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors',
                                selected
                                    ? chip[s]
                                    : 'bg-muted text-muted-foreground',
                            )}
                        >
                            <info.icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                            <span className="block leading-tight font-semibold">
                                {info.label}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                                {info.hint}
                            </span>
                        </span>
                    </label>
                );
            })}
        </div>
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
        <div className="px-4 py-3">
            <dt className="text-xs font-semibold text-muted-foreground">
                {label}
            </dt>
            <dd
                className={cn(
                    'mt-0.5 text-lg font-bold tabular-nums',
                    strong && 'text-status-critical-text',
                )}
            >
                {value > 0 ? formatRupees(Math.round(value)) : '—'}
            </dd>
        </div>
    );
}

/** What is already saved for the chosen day, so nothing is entered twice. */
function DayList({
    date,
    today,
    expenses,
    total,
    editing,
}: {
    date: string;
    today: string;
    expenses: Expense[];
    total: number;
    editing: boolean;
}) {
    return (
        <Panel className="xl:sticky xl:top-6">
            <header className="flex items-center gap-3.5 border-b px-5 py-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange">
                    <CalendarDays className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-[15px] leading-tight font-bold">
                        {date === today
                            ? t('Already saved today')
                            : t('Already saved on this day')}
                    </h2>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                        {formatDayLong(date)}
                    </p>
                </div>
            </header>

            {expenses.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
                    <ListChecks
                        className="size-7 text-muted-foreground/60"
                        aria-hidden="true"
                    />
                    <p className="text-sm text-muted-foreground">
                        {editing
                            ? t('No other expenses on this day.')
                            : t('Nothing saved for this day yet.')}
                    </p>
                </div>
            ) : (
                <>
                    <ul className="divide-y">
                        {expenses.map((e) => (
                            <li
                                key={e.id}
                                className="flex items-start justify-between gap-3 px-5 py-3"
                            >
                                <div className="min-w-0">
                                    <p className="truncate font-semibold">
                                        {e.name}
                                    </p>
                                    <div className="mt-1">
                                        <ExpenseStatusPill status={e.status} />
                                    </div>
                                </div>
                                <p className="shrink-0 font-bold tabular-nums">
                                    {formatRupees(Math.round(e.amount))}
                                </p>
                            </li>
                        ))}
                    </ul>
                    <div className="flex items-center justify-between border-t bg-muted/40 px-5 py-3">
                        <span className="text-sm font-semibold text-muted-foreground">
                            {countText(
                                expenses.length,
                                '1 expense',
                                ':count expenses',
                            )}
                        </span>
                        <span className="text-lg font-bold tabular-nums">
                            {formatRupees(Math.round(total))}
                        </span>
                    </div>
                </>
            )}
        </Panel>
    );
}

ExpenseForm.layout = (props: Props) => ({
    breadcrumbs: [
        { title: t('Expenses'), href: expensesIndex() },
        props.expense
            ? {
                  title: t('Edit :name', { name: props.expense.name }),
                  href: edit(props.expense.id),
              }
            : { title: t('Add expense'), href: create() },
    ],
});
