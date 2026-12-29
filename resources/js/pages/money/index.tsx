import { Link, router, usePage } from '@inertiajs/react';
import {
    ArrowDownLeft,
    ArrowLeftRight,
    ArrowUpRight,
    Landmark,
    Pencil,
    Search,
    Trash2,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import MoneyController from '@/actions/App/Http/Controllers/MoneyController';
import {
    EmptyState,
    Field,
    FormDialog,
    moneyInputClass,
    Page,
    Pill,
    RupeePrefix,
} from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { MoneyAccounts } from '@/components/money/money-accounts';
import {
    AccountField,
    MoveMoneyDialog,
} from '@/components/money/move-money-dialog';
import { accountIcon } from '@/components/money/types';
import type {
    AccountKey,
    AccountRow,
    Accounts,
} from '@/components/money/types';
import { formatDate } from '@/components/payments/format';
import {
    FilterChips,
    Pager,
    SearchBox,
} from '@/components/payments/list-tools';
import { RangeFilter } from '@/components/reports/range-filter';
import { rangeLabel } from '@/components/reports/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as moneyIndex } from '@/routes/money';
import { receipt as receiptRoute } from '@/routes/payments';
import type { Paginated } from '@/types/app';

type Kind = 'all' | 'in' | 'out' | 'move';

type Filters = {
    from: string;
    to: string;
    account: AccountKey | 'all';
    kind: Kind;
    q: string;
};

/** App\Services\MoneyService::entries */
type Entry = {
    kind: 'in' | 'vendor' | 'expense' | 'move' | 'correction';
    id: number;
    receipt: string | null;
    day: string;
    method: string | null;
    /** The account of a payment; a move has from and to instead. */
    account: string | null;
    from: string | null;
    to: string | null;
    amount: number;
    party: string | null;
    reference: string | null;
    note: string | null;
    by: string | null;
    /** A cheque or transfer that is not in the bank yet. */
    waiting: boolean;
};

type Props = {
    filters: Filters;
    today: string;
    accounts: Accounts;
    now: Accounts;
    entries: Paginated<Entry>;
};

function moneyUrl(filters: Filters, change: Partial<Filters>): string {
    const next = { ...filters, ...change };
    const query: Record<string, string> = { from: next.from, to: next.to };

    if (next.account !== 'all') {
        query.account = next.account;
    }

    if (next.kind !== 'all') {
        query.kind = next.kind;
    }

    if (next.q) {
        query.q = next.q;
    }

    return moneyIndex.url({ query });
}

/**
 * "Cash & bank": what is in cash, Easypaisa, JazzCash and the bank, moving
 * money to the bank, and every payment in and out in one list.
 */
export default function MoneyPage({
    filters,
    today,
    accounts,
    now,
    entries,
}: Props) {
    const { can } = usePage().props.auth;
    const [moving, setMoving] = useState<AccountKey | null>(null);
    const [fixing, setFixing] = useState(false);
    const [removing, setRemoving] = useState<Entry | null>(null);

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Cash & bank')}
            description={t(
                'How much is in cash, Easypaisa, JazzCash and the bank, and every payment in and out.',
            )}
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button
                        variant="outline"
                        onClick={() => setFixing(true)}
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Pencil />
                        {t('Set real balance')}
                    </Button>
                    <Button
                        onClick={() => setMoving('cash')}
                        className="h-11 rounded-xl font-semibold"
                    >
                        <Landmark />
                        {t('Move money to bank')}
                    </Button>
                </div>
            }
        >
            {/* What each account has now */}
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {now.rows.map((row) => (
                    <AccountCard
                        key={row.account}
                        row={row}
                        onMove={() => setMoving(row.account)}
                    />
                ))}
            </ul>

            <RangeFilter
                from={filters.from}
                to={filters.to}
                today={today}
                url={(range) => moneyUrl(filters, range)}
            />

            <MoneyAccounts
                accounts={accounts}
                date={filters.to}
                today={today}
            />

            {/* Every payment and every move */}
            <Panel>
                <PanelHeader
                    title={t('All payments')}
                    description={rangeLabel(filters.from, filters.to)}
                />
                <div className="flex flex-col gap-4 p-4 sm:px-6">
                    <FilterChips<Kind>
                        label={t('Type')}
                        value={filters.kind}
                        href={(kind) => moneyUrl(filters, { kind })}
                        options={[
                            { value: 'all', label: t('All') },
                            { value: 'in', label: t('Received') },
                            { value: 'out', label: t('Paid out') },
                            { value: 'move', label: t('Moved') },
                        ]}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                        <SearchBox
                            key={filters.q}
                            value={filters.q}
                            url={(q) => moneyUrl(filters, { q })}
                            placeholder={t(
                                'Search: name, receipt, reference or note',
                            )}
                            className="flex-1 basis-64"
                        />
                        <Select
                            value={filters.account}
                            onValueChange={(account) =>
                                router.get(
                                    moneyUrl(filters, {
                                        account: account as Filters['account'],
                                    }),
                                    {},
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                    },
                                )
                            }
                        >
                            <SelectTrigger
                                className="h-11 w-full rounded-xl sm:w-52"
                                aria-label={t('Account')}
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    {t('All accounts')}
                                </SelectItem>
                                {now.rows.map((a) => (
                                    <SelectItem
                                        key={a.account}
                                        value={a.account}
                                    >
                                        {t(a.label)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {entries.data.length === 0 ? (
                    <EmptyState
                        icon={filters.q ? Search : Wallet}
                        title={t('No payments found')}
                        description={t(
                            'Try other dates, or choose “All” above.',
                        )}
                        className="mx-4 mb-6 sm:mx-6"
                    />
                ) : (
                    <ul className="divide-y border-t">
                        {entries.data.map((entry) => (
                            <EntryRow
                                key={`${entry.kind}-${entry.id}`}
                                entry={entry}
                                onRemove={
                                    can.admin &&
                                    (entry.kind === 'move' ||
                                        entry.kind === 'correction')
                                        ? () => setRemoving(entry)
                                        : undefined
                                }
                            />
                        ))}
                    </ul>
                )}
                <Pager page={entries} noun={t('payments')} />
            </Panel>

            <MoveMoneyDialog
                from={moving}
                onClose={() => setMoving(null)}
                accounts={now.rows}
                date={today}
                today={today}
            />

            <FormDialog
                open={fixing}
                onOpenChange={setFixing}
                title={t('Set real balance')}
                description={t(
                    'Count the cash, or look in the app or the bank account, and type what is really there. The difference is kept in the list.',
                )}
                action={MoneyController.balance.form()}
            >
                {(errors) => (
                    <BalanceFields
                        accounts={now.rows}
                        today={today}
                        errors={errors}
                    />
                )}
            </FormDialog>

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t('Remove this entry?')}
                description={
                    removing
                        ? t(
                              ':amount on :date will be removed, and the balances go back.',
                              {
                                  amount: formatRupees(removing.amount),
                                  date: formatDate(removing.day),
                              },
                          )
                        : undefined
                }
                action={
                    removing ? MoneyController.destroy.form(removing.id) : null
                }
                submitLabel={t('Remove')}
                destructive
            />
        </Page>
    );
}

function AccountCard({ row, onMove }: { row: AccountRow; onMove: () => void }) {
    const Icon = accountIcon[row.account];
    const isBank = row.account === 'bank';

    return (
        <li
            className={cn(
                'flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card',
                isBank && 'border-primary/30 bg-primary/[0.04]',
            )}
        >
            <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-muted-foreground">
                        {t(row.label)}
                    </p>
                    <p
                        className={cn(
                            'text-xl font-bold tabular-nums',
                            row.balance < 0 && 'text-status-critical-text',
                        )}
                    >
                        {formatRupees(row.balance)}
                    </p>
                </div>
            </div>
            <p className="text-xs text-muted-foreground">
                {t('Today: received :in, paid :out', {
                    in: formatRupees(row.received),
                    out: formatRupees(row.paid),
                })}
            </p>
            {!isBank && (
                <Button
                    variant="outline"
                    onClick={onMove}
                    className="mt-auto h-10 rounded-xl font-semibold"
                >
                    <Landmark />
                    {t('Move to bank')}
                </Button>
            )}
        </li>
    );
}

function EntryRow({
    entry,
    onRemove,
}: {
    entry: Entry;
    onRemove?: () => void;
}) {
    const into = entry.kind === 'in';
    const own = entry.kind === 'move' || entry.kind === 'correction';
    const Icon = own ? ArrowLeftRight : into ? ArrowDownLeft : ArrowUpRight;

    const title =
        entry.kind === 'move'
            ? t('Moved from :from to :to', {
                  from: t(entry.from ?? ''),
                  to: t(entry.to ?? ''),
              })
            : entry.kind === 'correction'
              ? t(':account balance corrected', {
                    account: t(entry.from ?? entry.to ?? ''),
                })
              : entry.party;

    const kind = {
        in: t('Received from customer'),
        vendor: t('Paid to vendor'),
        expense: t('Expense'),
        move: null,
        correction: null,
    }[entry.kind];

    const sign = own
        ? entry.kind === 'correction'
            ? entry.to
                ? '+'
                : '−'
            : ''
        : into
          ? '+'
          : '−';

    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-6">
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                    own
                        ? 'bg-primary/10 text-primary'
                        : into
                          ? 'bg-status-good/12 text-status-good-text'
                          : 'bg-status-critical/12 text-status-critical-text',
                )}
            >
                <Icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 basis-48">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                    {entry.receipt ? (
                        <Link
                            href={receiptRoute.url(entry.receipt)}
                            className="hover:underline"
                        >
                            {title}
                        </Link>
                    ) : (
                        title
                    )}
                    {entry.account && (
                        <Pill tone="info">
                            {entry.method === 'cheque'
                                ? t('Cheque')
                                : t(entry.account)}
                        </Pill>
                    )}
                    {entry.waiting && (
                        <Pill tone="warning">{t('Waiting to clear')}</Pill>
                    )}
                </p>
                <p className="text-xs text-muted-foreground">
                    {[
                        formatDate(entry.day),
                        kind,
                        entry.reference,
                        entry.note,
                        entry.by && t('By :name', { name: entry.by }),
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </p>
            </div>
            <p
                className={cn(
                    'text-base font-bold tabular-nums',
                    !own &&
                        (into
                            ? 'text-status-good-text'
                            : 'text-status-critical-text'),
                )}
            >
                {sign} {formatRupees(entry.amount)}
            </p>
            {onRemove && (
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={onRemove}
                    aria-label={t('Remove')}
                    title={t('Remove')}
                    className="size-10 rounded-xl text-muted-foreground"
                >
                    <Trash2 />
                </Button>
            )}
        </li>
    );
}

function BalanceFields({
    accounts,
    today,
    errors,
}: {
    accounts: AccountRow[];
    today: string;
    errors: Record<string, string>;
}) {
    const [account, setAccount] = useState<string>('cash');
    const row = accounts.find((a) => a.account === account);

    return (
        <>
            <AccountField
                label={t('Account')}
                name="account"
                value={account}
                onChange={setAccount}
                accounts={accounts}
                error={errors.account}
            />
            <Field
                label={t('What is really there')}
                htmlFor="real-balance"
                error={errors.balance}
                hint={
                    row &&
                    t('Calculated: :amount', {
                        amount: formatRupees(row.balance),
                    })
                }
            >
                <div className="relative">
                    <RupeePrefix />
                    <Input
                        id="real-balance"
                        name="balance"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        required
                        placeholder="0"
                        className={moneyInputClass}
                    />
                </div>
            </Field>
            <Field
                label={t('At the end of')}
                htmlFor="balance-date"
                error={errors.moved_on}
            >
                <Input
                    id="balance-date"
                    name="moved_on"
                    type="date"
                    required
                    defaultValue={today}
                    max={today}
                    className="h-12"
                />
            </Field>
            <Field
                label={t('Note')}
                htmlFor="balance-note"
                error={errors.note}
                optional
            >
                <Input
                    id="balance-note"
                    name="note"
                    maxLength={500}
                    className="h-12"
                />
            </Field>
        </>
    );
}

MoneyPage.layout = {
    breadcrumbs: [{ title: t('Cash & bank'), href: moneyIndex() }],
};
