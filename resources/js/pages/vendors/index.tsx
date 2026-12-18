import { Link } from '@inertiajs/react';
import {
    Banknote,
    CheckCircle2,
    Link2,
    MapPin,
    MessageCircle,
    MoreVertical,
    Pencil,
    PhoneCall,
    Plus,
    Search,
    Store,
    Trash2,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import VendorController from '@/actions/App/Http/Controllers/VendorController';
import {
    EmptyState,
    Field,
    FormDialog,
    moneyInputClass,
    Page,
    Pill,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { StatCard } from '@/components/dashboard/stat-card';
import { FormLinkMenuItems, vendorFormMessage } from '@/components/form-link';
import { ContactButtons } from '@/components/purchasing/contact-buttons';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { VendorKindPill } from '@/components/purchasing/vendor-kind';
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
import { formatDayShort, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { formatTradeRate, rateSuffix } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import {
    create,
    edit,
    formLink,
    index as vendorsIndex,
} from '@/routes/vendors';
import type { Vendor } from '@/types/purchasing';

type Props = {
    vendors: Vendor[];
    today: string;
    /** Everything we owe to all vendors together. */
    totalPayable: number;
};

type StatusFilter = 'all' | 'active' | 'inactive';

const FILTERS: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: t('All') },
    { value: 'active', label: t('Active') },
    { value: 'inactive', label: t('Not active') },
];

const METHODS = [
    { value: 'cash', label: t('Cash') },
    { value: 'bank', label: t('Bank transfer') },
    { value: 'online', label: t('JazzCash / Easypaisa') },
    { value: 'cheque', label: t('Cheque') },
];

/*
| On wide screens the list is a table: the heading row and every vendor row
| share these four columns (through CSS subgrid), so the columns line up
| whatever is in them. On phones each vendor is a small card instead.
*/
const TABLE_COLUMNS =
    'lg:grid lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] lg:gap-x-8';
const ROW_COLUMNS = 'lg:col-span-full lg:grid-cols-subgrid lg:gap-x-8';

export default function Vendors({ vendors, today, totalPayable }: Props) {
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState<StatusFilter>('all');
    const [paying, setPaying] = useState<Vendor | null>(null);
    const [deleting, setDeleting] = useState<Vendor | null>(null);

    const activeCount = vendors.filter((v) => v.is_active).length;
    const reportedToday = vendors.filter(
        (v) => v.is_active && v.today_rates.length > 0,
    ).length;
    const owedCount = vendors.filter((v) => v.balance > 0).length;
    const counts: Record<StatusFilter, number> = {
        all: vendors.length,
        active: activeCount,
        inactive: vendors.length - activeCount,
    };

    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');

    const filtered = vendors.filter((v) => {
        if (status === 'active' && !v.is_active) {
            return false;
        }

        if (status === 'inactive' && v.is_active) {
            return false;
        }

        if (!q) {
            return true;
        }

        return (
            v.name.toLowerCase().includes(q) ||
            (v.contact_person ?? '').toLowerCase().includes(q) ||
            (v.location ?? '').toLowerCase().includes(q) ||
            (digits.length >= 3 &&
                (v.phone.includes(digits) ||
                    v.phone.includes(digits.replace(/^0/, ''))))
        );
    });

    return (
        <Page
            eyebrow={t('Buy')}
            title={t('Vendors')}
            description={t(
                'The farms and brokers you buy from, and how much you owe each one.',
            )}
            actions={
                <Button
                    asChild
                    className="h-11 rounded-xl px-5 font-semibold shadow-sm shadow-primary/25"
                >
                    <Link href={create()}>
                        <Plus />
                        {t('Add vendor')}
                    </Link>
                </Button>
            }
        >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard
                    featured
                    label={t('We owe vendors')}
                    value={formatRupees(totalPayable)}
                    icon={Wallet}
                    footnote={
                        owedCount > 0
                            ? owedCount === 1
                                ? t('To :owed_count vendor', {
                                      owed_count: owedCount,
                                  })
                                : t('To :owed_count vendors', {
                                      owed_count: owedCount,
                                  })
                            : t('Nothing to pay')
                    }
                />
                <StatCard
                    label={t('Vendors')}
                    value={String(activeCount)}
                    icon={Store}
                    footnote={
                        vendors.length > activeCount
                            ? t(':count more not active', {
                                  count: vendors.length - activeCount,
                              })
                            : t('All active')
                    }
                />
                <StatCard
                    label={t("Sent today's rate")}
                    value={t(':selected of :total', {
                        selected: reportedToday,
                        total: activeCount,
                    })}
                    icon={PhoneCall}
                    footnote={
                        activeCount > reportedToday
                            ? t(':active_count still to call', {
                                  active_count: activeCount - reportedToday,
                              })
                            : t('Everyone has sent a rate')
                    }
                />
            </div>

            <Panel className="overflow-hidden">
                {/* Toolbar: which vendors, and a search */}
                <div className="flex flex-col gap-3 border-b px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="flex w-full rounded-xl bg-muted p-1 sm:w-auto">
                        {FILTERS.map((f) => {
                            const selected = status === f.value;

                            return (
                                <button
                                    key={f.value}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setStatus(f.value)}
                                    className={cn(
                                        'flex h-9 flex-1 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap transition-[background-color,color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:flex-none',
                                        selected
                                            ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {f.label}
                                    <span
                                        className={cn(
                                            'min-w-5 rounded-md px-1.5 text-xs leading-5 font-bold tabular-nums',
                                            selected
                                                ? 'bg-primary/10 text-primary'
                                                : 'bg-background/70 text-muted-foreground',
                                        )}
                                    >
                                        {counts[f.value]}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="relative sm:w-72">
                        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t('Search name or phone')}
                            className="h-10 rounded-xl bg-background ps-9"
                            aria-label={t('Search vendors')}
                        />
                    </div>
                </div>

                {vendors.length === 0 ? (
                    <EmptyState
                        icon={Store}
                        title={t('No vendors yet')}
                        description={t(
                            'Add the farms and brokers you buy from. Then you can save their rates every day.',
                        )}
                        action={
                            <Button
                                asChild
                                className="h-11 rounded-xl px-5 font-semibold"
                            >
                                <Link href={create()}>
                                    <Plus />
                                    {t('Add your first vendor')}
                                </Link>
                            </Button>
                        }
                        className="m-4 sm:m-6"
                    />
                ) : filtered.length === 0 ? (
                    <EmptyState
                        icon={Search}
                        title={t('No vendor found')}
                        description={t('Try another name or phone number.')}
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <div className={TABLE_COLUMNS}>
                        <div
                            aria-hidden="true"
                            className={cn(
                                'hidden border-b bg-muted/50 px-5 py-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase',
                                ROW_COLUMNS,
                                'lg:grid',
                            )}
                        >
                            <span>{t('Vendor')}</span>
                            <span>{t("Today's rate")}</span>
                            <span className="text-end">{t('Balance')}</span>
                            <span />
                        </div>

                        <ul className={cn('divide-y', ROW_COLUMNS, 'lg:grid')}>
                            {filtered.map((vendor) => (
                                <VendorRow
                                    key={vendor.id}
                                    vendor={vendor}
                                    onPay={() => setPaying(vendor)}
                                    onDelete={() => setDeleting(vendor)}
                                />
                            ))}
                        </ul>
                    </div>
                )}
            </Panel>

            {/* Money paid to a vendor */}
            <FormDialog
                open={paying !== null}
                onOpenChange={(open) => !open && setPaying(null)}
                title={t('Pay vendor')}
                description={
                    paying
                        ? paying.balance > 0
                            ? t(':name · we owe :balance', {
                                  name: paying.name,
                                  balance: formatRupees(paying.balance),
                              })
                            : t(':name · nothing to pay right now', {
                                  name: paying.name,
                              })
                        : ''
                }
                action={paying ? VendorController.pay.form(paying.id) : null}
                submitLabel={t('Save payment')}
                formKey={paying?.id}
            >
                {(errors) => (
                    <>
                        <Field
                            label={t('Money paid')}
                            htmlFor="pay-amount"
                            error={errors.amount}
                        >
                            <div className="relative">
                                <RupeePrefix />
                                <Input
                                    id="pay-amount"
                                    name="amount"
                                    type="number"
                                    inputMode="decimal"
                                    min="1"
                                    step="1"
                                    required
                                    autoFocus
                                    placeholder="0"
                                    className={moneyInputClass}
                                />
                            </div>
                        </Field>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field
                                label={t('Date')}
                                htmlFor="pay-date"
                                error={errors.paid_on}
                            >
                                <Input
                                    id="pay-date"
                                    name="paid_on"
                                    type="date"
                                    required
                                    defaultValue={today}
                                    max={today}
                                    className="h-12"
                                />
                            </Field>
                            <Field label={t('Paid by')} error={errors.method}>
                                <Select name="method" defaultValue="cash">
                                    <SelectTrigger className="h-12 w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {METHODS.map((m) => (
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
                        </div>
                        <Field
                            label={t('Note')}
                            htmlFor="pay-note"
                            error={errors.note}
                            optional
                        >
                            <Input
                                id="pay-note"
                                name="note"
                                maxLength={500}
                                placeholder={t(
                                    'e.g. Cheque number, who took the money',
                                )}
                                className="h-12"
                            />
                        </Field>
                    </>
                )}
            </FormDialog>

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Delete :name?', {
                    name: deleting?.name ?? t('vendor'),
                })}
                description={
                    deleting && deleting.rates_count > 0
                        ? deleting.rates_count === 1
                            ? t(
                                  'This also deletes their :rates_count saved rate. A vendor you have bought from cannot be deleted: edit it and untick "Active" instead.',
                                  { rates_count: deleting.rates_count },
                              )
                            : t(
                                  'This also deletes their :rates_count saved rates. A vendor you have bought from cannot be deleted: edit it and untick "Active" instead.',
                                  { rates_count: deleting.rates_count },
                              )
                        : t('This cannot be undone.')
                }
                action={
                    deleting ? VendorController.destroy.form(deleting.id) : null
                }
                submitLabel={t('Delete')}
                destructive
            />
        </Page>
    );
}

Vendors.layout = {
    breadcrumbs: [{ title: t('Vendors'), href: vendorsIndex() }],
};

/** One vendor: who they are, their rate, what we owe them, and what you can do. */
function VendorRow({
    vendor,
    onPay,
    onDelete,
}: {
    vendor: Vendor;
    onPay: () => void;
    onDelete: () => void;
}) {
    return (
        <li
            className={cn(
                'grid grid-cols-2 items-center gap-x-4 gap-y-3.5 px-4 py-4 transition-colors hover:bg-muted/40 sm:px-5',
                ROW_COLUMNS,
            )}
        >
            {/* Who */}
            <div
                className={cn(
                    'col-span-2 flex min-w-0 items-center gap-3 lg:col-span-1',
                    !vendor.is_active && 'opacity-60',
                )}
            >
                <VendorAvatar name={vendor.name} />
                <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <Link
                            href={edit(vendor.id)}
                            className="truncate font-semibold underline-offset-4 hover:text-primary hover:underline focus-visible:underline focus-visible:outline-none"
                        >
                            {vendor.name}
                        </Link>
                        <VendorKindPill kind={vendor.kind} brokerOnly />
                        {!vendor.is_active && (
                            <Pill tone="muted">{t('Not active')}</Pill>
                        )}
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                        <bdi dir="ltr" className="tabular-nums">
                            {vendor.phone_display}
                        </bdi>
                        {vendor.contact_person && (
                            <>
                                <Dot />
                                <span>{vendor.contact_person}</span>
                            </>
                        )}
                        {vendor.location && (
                            <>
                                <Dot />
                                <span className="inline-flex items-center gap-1">
                                    <MapPin className="size-3.5 shrink-0" />
                                    {vendor.location}
                                </span>
                            </>
                        )}
                    </p>
                </div>
            </div>

            {/* Rate */}
            <div className={cn('min-w-0', !vendor.is_active && 'opacity-60')}>
                <RateCell vendor={vendor} />
            </div>

            {/* Money */}
            <div
                className={cn(
                    'flex flex-col items-end gap-0.5 text-end',
                    !vendor.is_active && 'opacity-60',
                )}
            >
                <BalanceCell balance={vendor.balance} />
            </div>

            {/* Actions */}
            <div className="col-span-2 flex items-center justify-between gap-2 lg:col-span-1 lg:justify-end">
                <ContactButtons
                    phone={vendor.phone}
                    name={vendor.name}
                    message={vendorFormMessage(vendor.form_url)}
                />
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        onClick={onPay}
                        className="h-10 rounded-xl px-3.5 font-semibold"
                    >
                        <Banknote />
                        {t('Pay vendor')}
                    </Button>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="icon"
                                className="size-10 rounded-xl"
                                aria-label={t('More actions for :name', {
                                    name: vendor.name,
                                })}
                            >
                                <MoreVertical />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-48">
                            <DropdownMenuItem asChild>
                                <Link href={edit(vendor.id)}>
                                    <Pencil />
                                    {t('Edit vendor')}
                                </Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <FormLinkMenuItems
                                url={vendor.form_url}
                                phone={vendor.phone}
                                message={vendorFormMessage(vendor.form_url)}
                                resetUrl={formLink.url(vendor.id)}
                                sendLabel={t('Send rate form on WhatsApp')}
                            />
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                onSelect={onDelete}
                                className="text-destructive focus:text-destructive"
                            >
                                <Trash2 />
                                {t('Delete vendor')}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </li>
    );
}

/** Today's rates, else the last rate we have, else a note that there is none. */
function RateCell({ vendor }: { vendor: Vendor }) {
    if (vendor.today_rates.length > 0) {
        return (
            <>
                <p className="mb-1 text-xs font-medium text-muted-foreground lg:hidden">
                    {t("Today's rate")}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    {vendor.today_rates.map((r) => (
                        <RateValue
                            key={r.poultry_type}
                            type={r.poultry_type}
                            rate={r.rate}
                        />
                    ))}
                </div>
            </>
        );
    }

    if (vendor.latest_rate) {
        return (
            <>
                <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    {vendor.latest_rate.source === 'whatsapp' ? (
                        <MessageCircle className="size-3" />
                    ) : vendor.latest_rate.source === 'form' ? (
                        <Link2 className="size-3" />
                    ) : (
                        <PhoneCall className="size-3" />
                    )}
                    {t('Last rate · :date', {
                        date: formatDayShort(vendor.latest_rate.date),
                    })}
                </p>
                <RateValue
                    type={vendor.latest_rate.poultry_type}
                    rate={vendor.latest_rate.rate}
                    muted
                />
            </>
        );
    }

    return (
        <span className="text-sm text-muted-foreground">
            {t('No rates yet')}
        </span>
    );
}

function RateValue({
    type,
    rate,
    muted = false,
}: {
    type: PoultryType;
    rate: number;
    muted?: boolean;
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-2 text-sm font-semibold tabular-nums',
                muted && 'text-muted-foreground',
            )}
        >
            <TypeBadge type={type} />
            <span>
                {formatTradeRate(type, rate)}
                <span className="text-xs font-medium text-muted-foreground">
                    {rateSuffix(type)}
                </span>
            </span>
        </span>
    );
}

/** What we owe the vendor (negative = we paid in advance). */
function BalanceCell({ balance }: { balance: number }) {
    if (balance > 0) {
        return (
            <>
                <span className="text-xs font-medium text-muted-foreground">
                    {t('We owe')}
                </span>
                <span className="text-base leading-tight font-bold tabular-nums">
                    {formatRupees(balance)}
                </span>
            </>
        );
    }

    if (balance < 0) {
        return (
            <>
                <span className="text-xs font-medium text-brand-blue dark:text-blue-300">
                    {t('Paid in advance')}
                </span>
                <span className="text-base leading-tight font-bold tabular-nums">
                    {formatRupees(Math.abs(balance))}
                </span>
            </>
        );
    }

    return (
        <Pill tone="good" icon={CheckCircle2}>
            {t('Nothing to pay')}
        </Pill>
    );
}

function Dot() {
    return (
        <span
            aria-hidden="true"
            className="size-1 rounded-full bg-muted-foreground/40"
        />
    );
}
