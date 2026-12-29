import { Link, usePage } from '@inertiajs/react';
import {
    Banknote,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    CircleAlert,
    MoreVertical,
    Pencil,
    Plus,
    Receipt,
    Search,
    Trash2,
    UserRound,
    Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import ExpenseController from '@/actions/App/Http/Controllers/ExpenseController';
import {
    EmptyState,
    Field,
    FormDialog,
    moneyInputClass,
    Page,
    Pill,
    RupeePrefix,
    Segmented,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { StatCard } from '@/components/dashboard/stat-card';
import { PAY_METHODS } from '@/components/payments/methods';
import {
    countText,
    EXPENSE_STATUS,
    ExpenseStatusPill,
} from '@/components/expenses/expense-status';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatDayLong, formatRupees, parseLocalDate } from '@/lib/format';
import { dateLocale, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { create, edit, index as expensesIndex } from '@/routes/expenses';
import type {
    Expense,
    ExpenseDay,
    ExpenseStatus,
    ExpenseTotals,
} from '@/types/app';

type Props = {
    /** The month on screen, YYYY-MM. */
    month: string;
    currentMonth: string;
    prevMonth: string;
    /** null when the month on screen is this month. */
    nextMonth: string | null;
    today: string;
    /** The month's expenses grouped by day, newest day first. */
    days: ExpenseDay[];
    monthTotals: ExpenseTotals;
    todayTotals: ExpenseTotals;
    /** Everything still to be paid, from any month. */
    owed: { amount: number; count: number };
};

type StatusFilter = 'all' | ExpenseStatus;

const monthName = new Intl.DateTimeFormat(dateLocale, {
    month: 'long',
    year: 'numeric',
});

const formatMonth = (month: string) =>
    monthName.format(parseLocalDate(`${month}-01`));

const rupees = (value: number) => formatRupees(Math.round(value));

export default function Expenses({
    month,
    currentMonth,
    prevMonth,
    nextMonth,
    today,
    days,
    monthTotals,
    todayTotals,
    owed,
}: Props) {
    const { can } = usePage().props.auth;
    const [filter, setFilter] = useState<StatusFilter>('all');
    const [search, setSearch] = useState('');
    const [paying, setPaying] = useState<Expense | null>(null);
    const [deleting, setDeleting] = useState<Expense | null>(null);

    const counts = useMemo(() => {
        const all = days.flatMap((d) => d.expenses);

        return {
            all: all.length,
            paid: all.filter((e) => e.status === 'paid').length,
            partial: all.filter((e) => e.status === 'partial').length,
            unpaid: all.filter((e) => e.status === 'unpaid').length,
        };
    }, [days]);

    // Days keep their full totals; only the rows shown are filtered.
    const shown = useMemo(() => {
        const term = search.trim().toLowerCase();

        return days
            .map((day) => ({
                ...day,
                rows: day.expenses.filter(
                    (e) =>
                        (filter === 'all' || e.status === filter) &&
                        (term === '' ||
                            e.name.toLowerCase().includes(term) ||
                            (e.reason ?? '').toLowerCase().includes(term)),
                ),
            }))
            .filter((day) => day.rows.length > 0);
    }, [days, filter, search]);

    const addButton = (date?: string) => (
        <Button
            asChild
            className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
        >
            <Link href={create(date ? { query: { date } } : undefined)}>
                <Plus />
                {t('Add expense')}
            </Link>
        </Button>
    );

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Expenses')}
            description={t(
                'Everything the business spends, kept day by day, with what is paid and what is still payable.',
            )}
            actions={addButton()}
        >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    featured
                    label={t('Spent today')}
                    value={rupees(todayTotals.total)}
                    icon={Receipt}
                    footnote={countText(
                        todayTotals.count,
                        '1 expense today',
                        ':count expenses today',
                    )}
                />
                <StatCard
                    label={t('Spent in :month', { month: formatMonth(month) })}
                    value={rupees(monthTotals.total)}
                    icon={CalendarDays}
                    footnote={countText(
                        monthTotals.count,
                        '1 expense',
                        ':count expenses',
                    )}
                />
                <StatCard
                    label={t('Paid in :month', { month: formatMonth(month) })}
                    value={rupees(monthTotals.paid)}
                    icon={Wallet}
                    footnote={
                        monthTotals.remaining > 0
                            ? t(':amount of it still to pay', {
                                  amount: rupees(monthTotals.remaining),
                              })
                            : t('Nothing left to pay this month')
                    }
                />
                <StatCard
                    label={t('Still to pay (all months)')}
                    value={rupees(owed.amount)}
                    icon={CircleAlert}
                    footnote={countText(
                        owed.count,
                        '1 expense half paid or unpaid',
                        ':count expenses half paid or unpaid',
                    )}
                />
            </div>

            {/* Month, status and search */}
            <div className="flex flex-wrap items-center gap-3">
                <MonthStepper
                    month={month}
                    currentMonth={currentMonth}
                    prevMonth={prevMonth}
                    nextMonth={nextMonth}
                />
                <Segmented
                    label={t('Show')}
                    value={filter}
                    onChange={setFilter}
                    className="overflow-x-auto"
                    options={[
                        { value: 'all', label: t('All'), count: counts.all },
                        {
                            value: 'paid',
                            label: EXPENSE_STATUS.paid.label,
                            dot: 'bg-status-good',
                            count: counts.paid,
                        },
                        {
                            value: 'partial',
                            label: EXPENSE_STATUS.partial.label,
                            dot: 'bg-status-warning',
                            count: counts.partial,
                        },
                        {
                            value: 'unpaid',
                            label: EXPENSE_STATUS.unpaid.label,
                            dot: 'bg-status-critical',
                            count: counts.unpaid,
                        },
                    ]}
                />
                <div className="relative min-w-48 flex-1">
                    <Search
                        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <Input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('Search by name or reason')}
                        aria-label={t('Search expenses')}
                        className="h-10 rounded-xl ps-9"
                    />
                </div>
            </div>

            {days.length === 0 ? (
                <EmptyState
                    icon={Receipt}
                    title={t('No expenses in :month', {
                        month: formatMonth(month),
                    })}
                    description={t(
                        'When money is spent, press “Add expense” to save it for that day.',
                    )}
                    action={addButton()}
                />
            ) : shown.length === 0 ? (
                <EmptyState
                    icon={Search}
                    title={t('Nothing matches')}
                    description={t('Try another search or show all.')}
                    action={
                        <Button
                            variant="outline"
                            className="h-11 rounded-xl px-5"
                            onClick={() => {
                                setFilter('all');
                                setSearch('');
                            }}
                        >
                            {t('Show all')}
                        </Button>
                    }
                />
            ) : (
                <div className="grid gap-5">
                    {shown.map((day) => (
                        <DayPanel
                            key={day.date}
                            day={day}
                            rows={day.rows}
                            today={today}
                            canDelete={can.admin}
                            onPay={setPaying}
                            onDelete={setDeleting}
                        />
                    ))}
                </div>
            )}

            <PayDialog expense={paying} onClose={() => setPaying(null)} />

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Delete this expense?')}
                description={
                    deleting
                        ? t(
                              '“:name” of :amount on :date will be removed. This cannot be undone.',
                              {
                                  name: deleting.name,
                                  amount: rupees(deleting.amount),
                                  date: formatDayLong(deleting.date),
                              },
                          )
                        : ''
                }
                action={
                    deleting
                        ? ExpenseController.destroy.form(deleting.id)
                        : null
                }
                submitLabel={t('Delete')}
                destructive
            />
        </Page>
    );
}

/** "‹  December 2026  ›" */
function MonthStepper({
    month,
    currentMonth,
    prevMonth,
    nextMonth,
}: {
    month: string;
    currentMonth: string;
    prevMonth: string;
    nextMonth: string | null;
}) {
    const arrow =
        'flex size-10 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';
    const href = (m: string) => expensesIndex({ query: { month: m } });

    return (
        <div className="flex items-center gap-2">
            <div className="flex h-10 items-stretch overflow-hidden rounded-xl border bg-card shadow-xs">
                <Link
                    href={href(prevMonth)}
                    preserveScroll
                    className={arrow}
                    aria-label={t('Previous month')}
                >
                    <ChevronLeft className="size-4.5" />
                </Link>
                <span className="flex min-w-36 items-center justify-center gap-2 border-x px-3 text-sm font-semibold">
                    <CalendarDays
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                    />
                    {formatMonth(month)}
                </span>
                {nextMonth ? (
                    <Link
                        href={href(nextMonth)}
                        preserveScroll
                        className={arrow}
                        aria-label={t('Next month')}
                    >
                        <ChevronRight className="size-4.5" />
                    </Link>
                ) : (
                    <span
                        className={cn(arrow, 'pointer-events-none opacity-35')}
                        aria-hidden="true"
                    >
                        <ChevronRight className="size-4.5" />
                    </span>
                )}
            </div>
            {month !== currentMonth && (
                <Button
                    variant="ghost"
                    asChild
                    className="h-10 rounded-xl px-3 font-semibold text-primary"
                >
                    <Link href={expensesIndex()}>{t('This month')}</Link>
                </Button>
            )}
        </div>
    );
}

/** One day: its totals on top, then each expense. */
function DayPanel({
    day,
    rows,
    today,
    canDelete,
    onPay,
    onDelete,
}: {
    day: ExpenseDay;
    rows: Expense[];
    today: string;
    canDelete: boolean;
    onPay: (expense: Expense) => void;
    onDelete: (expense: Expense) => void;
}) {
    return (
        <Panel className="overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b bg-muted/30 px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
                        <CalendarDays className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="truncate text-base font-bold">
                            {day.date === today && (
                                <span className="text-primary">
                                    {t('Today')} ·{' '}
                                </span>
                            )}
                            {formatDayLong(day.date)}
                        </h2>
                        <p className="text-xs font-medium text-muted-foreground">
                            {countText(
                                day.count,
                                '1 expense',
                                ':count expenses',
                            )}
                        </p>
                    </div>
                </div>

                <dl className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                    <DayFigure label={t('Total')} value={day.total} />
                    <DayFigure label={t('Paid')} value={day.paid} />
                    <DayFigure
                        label={t('Still to pay')}
                        value={day.remaining}
                        alert={day.remaining > 0}
                    />
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-9 rounded-lg"
                    >
                        <Link href={create({ query: { date: day.date } })}>
                            <Plus />
                            {t('Add for this day')}
                        </Link>
                    </Button>
                </dl>
            </header>

            <ul className="divide-y">
                {rows.map((expense) => (
                    <ExpenseRow
                        key={expense.id}
                        expense={expense}
                        canDelete={canDelete}
                        onPay={() => onPay(expense)}
                        onDelete={() => onDelete(expense)}
                    />
                ))}
            </ul>
        </Panel>
    );
}

function DayFigure({
    label,
    value,
    alert = false,
}: {
    label: string;
    value: number;
    alert?: boolean;
}) {
    return (
        <div>
            <dt className="text-xs font-medium text-muted-foreground">
                {label}
            </dt>
            <dd
                className={cn(
                    'font-bold tabular-nums',
                    alert && 'text-status-critical-text',
                )}
            >
                {rupees(value)}
            </dd>
        </div>
    );
}

function ExpenseRow({
    expense,
    canDelete,
    onPay,
    onDelete,
}: {
    expense: Expense;
    canDelete: boolean;
    onPay: () => void;
    onDelete: () => void;
}) {
    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 sm:px-6">
            <div className="min-w-0 flex-1 basis-60">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="truncate">{expense.name}</span>
                    <ExpenseStatusPill status={expense.status} />
                    {expense.paid_amount > 0 && expense.method !== 'cash' && (
                        <Pill tone="info">{t(expense.method_label)}</Pill>
                    )}
                    {expense.driver && (
                        <Pill tone="info" icon={UserRound}>
                            {t('Driver: :name', { name: expense.driver.name })}
                        </Pill>
                    )}
                </p>
                {expense.reason && (
                    <p className="mt-1 text-sm text-muted-foreground">
                        {expense.reason}
                    </p>
                )}
                {expense.created_by && (
                    <p className="mt-1 text-xs text-muted-foreground">
                        {t('Saved by :name', { name: expense.created_by.name })}
                    </p>
                )}
            </div>

            <div className="shrink-0 text-end">
                <p className="text-lg leading-tight font-bold tabular-nums">
                    {rupees(expense.amount)}
                </p>
                <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {expense.status === 'paid'
                        ? t('All paid')
                        : expense.status === 'unpaid'
                          ? t(':amount to pay', {
                                amount: rupees(expense.remaining),
                            })
                          : t(':paid paid · :left to pay', {
                                paid: rupees(expense.paid_amount),
                                left: rupees(expense.remaining),
                            })}
                </p>
            </div>

            <div className="flex items-center gap-2">
                {expense.remaining > 0 && (
                    <Button
                        variant="outline"
                        onClick={onPay}
                        className="h-10 rounded-xl px-3 font-semibold"
                    >
                        <Banknote />
                        {t('Pay')}
                    </Button>
                )}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="size-10 rounded-xl"
                            aria-label={t('More for :name', {
                                name: expense.name,
                            })}
                        >
                            <MoreVertical />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                            <Link href={edit(expense.id)}>
                                <Pencil />
                                {t('Edit')}
                            </Link>
                        </DropdownMenuItem>
                        {canDelete && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    variant="destructive"
                                    onSelect={onDelete}
                                >
                                    <Trash2 />
                                    {t('Delete')}
                                </DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </li>
    );
}

/** Pay off some or all of what is still owed on one expense. */
function PayDialog({
    expense,
    onClose,
}: {
    expense: Expense | null;
    onClose: () => void;
}) {
    const [amount, setAmount] = useState('');

    return (
        <FormDialog
            open={expense !== null}
            onOpenChange={(open) => {
                if (!open) {
                    onClose();
                    setAmount('');
                }
            }}
            formKey={expense?.id}
            title={t('Pay expense')}
            description={
                expense
                    ? t(':name · :left still to pay', {
                          name: expense.name,
                          left: rupees(expense.remaining),
                      })
                    : ''
            }
            action={expense ? ExpenseController.pay.form(expense.id) : null}
            submitLabel={t('Save payment')}
        >
            {(errors) =>
                expense && (
                    <>
                        <Field
                            label={t('Amount paid now')}
                            htmlFor="expense-pay-amount"
                            error={errors.amount}
                            hint={t(
                                'Pay all of it and the expense becomes fully paid.',
                            )}
                        >
                            <div className="flex flex-wrap gap-2">
                                <div className="relative min-w-40 flex-1">
                                    <RupeePrefix />
                                    <Input
                                        id="expense-pay-amount"
                                        name="amount"
                                        type="number"
                                        inputMode="decimal"
                                        required
                                        autoFocus
                                        min="1"
                                        step="any"
                                        max={expense.remaining}
                                        value={amount}
                                        onChange={(e) =>
                                            setAmount(e.target.value)
                                        }
                                        placeholder="0"
                                        className={moneyInputClass}
                                    />
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-12 rounded-xl px-4 font-semibold"
                                    onClick={() =>
                                        setAmount(String(expense.remaining))
                                    }
                                >
                                    {t('Pay all :amount', {
                                        amount: rupees(expense.remaining),
                                    })}
                                </Button>
                            </div>
                        </Field>
                        {/* An expense has one method: the rest counts with what is paid already. */}
                        {expense.paid_amount > 0 ? (
                            <p className="text-sm text-muted-foreground">
                                {t('Paid from: :method', {
                                    method: t(expense.method_label),
                                })}
                            </p>
                        ) : (
                            <Field label={t('Paid from')} error={errors.method}>
                                <Select
                                    name="method"
                                    defaultValue={expense.method}
                                >
                                    <SelectTrigger
                                        className="h-12 w-full"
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
                    </>
                )
            }
        </FormDialog>
    );
}

Expenses.layout = {
    breadcrumbs: [{ title: t('Expenses'), href: expensesIndex() }],
};
