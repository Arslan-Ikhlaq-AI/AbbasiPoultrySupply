import { router, usePage } from '@inertiajs/react';
import {
    ArrowUpRight,
    Banknote,
    CalendarClock,
    CheckCircle2,
    Hash,
    Landmark,
    PiggyBank,
    ScrollText,
    Search,
    Smartphone,
    Store,
    Trash2,
    UserRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import VendorPaymentController from '@/actions/App/Http/Controllers/VendorPaymentController';
import {
    EmptyState,
    Field,
    FormDialog,
    moneyInputClass,
    Page,
    Pill,
    RupeePrefix,
} from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { StatCard } from '@/components/dashboard/stat-card';
import { daysAgoLabel, formatDate } from '@/components/payments/format';
import { Pager, SearchBox } from '@/components/payments/list-tools';
import { payable } from '@/components/payments/methods';
import { PaymentsNav } from '@/components/payments/payments-nav';
import {
    GuaranteeClaims,
    GuaranteeDialog,
    OpenGuarantees,
} from '@/components/purchasing/guarantee';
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
import { index as paymentsIndex } from '@/routes/payments';
import { index as vendorPaymentsIndex } from '@/routes/vendor-payments';
import type { Option, Paginated, PaymentMethod, Pickup } from '@/types/app';

type VendorRow = {
    id: number;
    name: string;
    kind: string;
    phone: string;
    phone_display: string;
    location: string | null;
    is_active: boolean;
    /** What we owe them (negative = we paid in advance). */
    balance: number;
    last_paid_on: string | null;
    last_bought_on: string | null;
    days_since_paid: number | null;
};

type VendorPayment = {
    id: number;
    amount: number;
    paid_on: string;
    method: PaymentMethod;
    method_label: string;
    reference: string | null;
    note: string | null;
    vendor: { id: number; name: string; kind: string } | null;
    created_by: { id: number; name: string } | null;
    created_at: string | null;
};

type Filters = {
    from: string;
    to: string;
    vendor: number | null;
    method: string;
    q: string;
};

type Props = {
    filters: Filters;
    today: string;
    vendors: VendorRow[];
    payments: Paginated<VendorPayment>;
    summary: {
        payable: number;
        vendors_owed: number;
        advance: number;
        paid: number;
        paid_count: number;
        paid_today: number;
        by_method: { value: string; label: string; amount: number }[];
    };
    /** Taken on guarantee and not finished: not in the balances yet. */
    guarantees: Pickup[];
    /** Finished between the chosen dates. */
    claims: Pickup[];
    vendorOptions: Option[];
    methods: Option[];
};

const methodIcon: Record<PaymentMethod, LucideIcon> = {
    cash: Banknote,
    bank: Landmark,
    easypaisa: Smartphone,
    jazzcash: Smartphone,
    online: Smartphone,
    cheque: ScrollText,
};

function vendorsUrl(filters: Filters, change: Partial<Filters>): string {
    const next = { ...filters, ...change };
    const query: Record<string, string> = { from: next.from, to: next.to };

    if (next.vendor) {
        query.vendor = String(next.vendor);
    }

    if (next.method !== 'all') {
        query.method = next.method;
    }

    if (next.q) {
        query.q = next.q;
    }

    return vendorPaymentsIndex.url({ query });
}

/**
 * Money going out: what we owe every vendor and broker, paying them, and
 * every payment made.
 */
export default function VendorPayments({
    filters,
    today,
    vendors,
    payments,
    summary,
    guarantees,
    claims,
    vendorOptions,
    methods,
}: Props) {
    const { can } = usePage().props.auth;
    const [paying, setPaying] = useState<VendorRow | null>(null);
    // Filled in when a guarantee claim is paid; empty for "Pay" on a vendor.
    const [payAmount, setPayAmount] = useState<number | null>(null);
    const [finishing, setFinishing] = useState<Pickup | null>(null);
    const [removing, setRemoving] = useState<VendorPayment | null>(null);
    const [query, setQuery] = useState('');
    const [showAll, setShowAll] = useState(false);

    const q = query.trim().toLowerCase();
    const owed = vendors.filter((v) => v.balance > 0);
    const list = (showAll || q !== '' ? vendors : owed).filter(
        (v) =>
            q === '' ||
            v.name.toLowerCase().includes(q) ||
            (v.location ?? '').toLowerCase().includes(q),
    );

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Payments')}
            description={t(
                'What is payable to vendors and brokers, and every payment we made to them.',
            )}
        >
            <PaymentsNav />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    featured
                    label={t('Payable to vendors')}
                    value={formatRupees(summary.payable)}
                    icon={ArrowUpRight}
                    footnote={
                        summary.vendors_owed > 0
                            ? summary.vendors_owed === 1
                                ? t('1 vendor to pay')
                                : t(':count vendors to pay', {
                                      count: summary.vendors_owed,
                                  })
                            : t('Nothing to pay')
                    }
                />
                <StatCard
                    label={t('Paid today')}
                    value={formatRupees(summary.paid_today)}
                    icon={CheckCircle2}
                    footnote={t('Money given to vendors today')}
                />
                <StatCard
                    label={t('Paid :range', {
                        range: rangeLabel(filters.from, filters.to),
                    })}
                    value={formatRupees(summary.paid)}
                    icon={CalendarClock}
                    footnote={
                        summary.paid_count === 1
                            ? t('1 payment')
                            : t(':count payments', {
                                  count: summary.paid_count,
                              })
                    }
                />
                <StatCard
                    label={t('Paid in advance')}
                    value={formatRupees(summary.advance)}
                    icon={PiggyBank}
                    footnote={t('Vendors we paid more than was payable')}
                />
            </div>

            <OpenGuarantees items={guarantees} onFinish={setFinishing} />
            <GuaranteeDialog
                item={finishing}
                action={(id) => PurchasePlanController.finishGuarantee.form(id)}
                onClose={() => setFinishing(null)}
            />

            {/* 1. Who we owe */}
            <Panel>
                <PanelHeader
                    title={t('Payables')}
                    description={t('The biggest amount is at the top.')}
                    action={
                        <Button
                            variant="ghost"
                            onClick={() => setShowAll((v) => !v)}
                            className="h-9 rounded-lg font-semibold"
                        >
                            {showAll
                                ? t('Only vendors with a payable')
                                : t('Show all vendors (:count)', {
                                      count: vendors.length,
                                  })}
                        </Button>
                    }
                />
                <div className="relative mx-4 mt-4 sm:mx-6">
                    <Search
                        className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <Input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t('Find a vendor')}
                        aria-label={t('Find a vendor')}
                        className="h-12 rounded-xl ps-11 text-base md:text-base"
                    />
                </div>

                {list.length === 0 ? (
                    <EmptyState
                        icon={q ? Search : CheckCircle2}
                        title={q ? t('No vendor found') : t('Nothing to pay')}
                        description={
                            q
                                ? undefined
                                : t('Every vendor is paid up. Well done!')
                        }
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <ul className="mt-4 divide-y border-t">
                        {list.map((vendor) => (
                            <li
                                key={vendor.id}
                                className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-6"
                            >
                                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
                                    <Store
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </span>
                                <div className="min-w-0 flex-1 basis-48">
                                    <p className="flex flex-wrap items-center gap-2 text-base font-bold">
                                        <span className="truncate">
                                            {vendor.name}
                                        </span>
                                        {vendor.kind === 'broker' && (
                                            <Pill tone="info">
                                                {t('Broker')}
                                            </Pill>
                                        )}
                                        {!vendor.is_active && (
                                            <Pill tone="muted">
                                                {t('Inactive')}
                                            </Pill>
                                        )}
                                    </p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {[
                                            vendor.location,
                                            vendor.last_paid_on
                                                ? t('Last paid :when', {
                                                      when: daysAgoLabel(
                                                          vendor.days_since_paid ??
                                                              0,
                                                      ).toLowerCase(),
                                                  })
                                                : t('Never paid'),
                                            vendor.last_bought_on
                                                ? t('Last bought :date', {
                                                      date: formatDate(
                                                          vendor.last_bought_on,
                                                      ),
                                                  })
                                                : null,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                </div>

                                <p
                                    className={cn(
                                        'text-lg font-bold tabular-nums',
                                        vendor.balance > 0
                                            ? 'text-status-critical-text'
                                            : vendor.balance < 0
                                              ? 'text-status-good-text'
                                              : 'text-muted-foreground',
                                    )}
                                >
                                    {vendor.balance > 0
                                        ? t('Payable :amount', {
                                              amount: formatRupees(
                                                  vendor.balance,
                                              ),
                                          })
                                        : vendor.balance < 0
                                          ? t(':amount advance', {
                                                amount: formatRupees(
                                                    -vendor.balance,
                                                ),
                                            })
                                          : t('Paid up')}
                                </p>

                                <div className="flex w-full items-center gap-2 sm:w-auto">
                                    {vendor.phone && (
                                        <ContactLinks
                                            phone={vendor.phone}
                                            name={vendor.name}
                                        />
                                    )}
                                    <Button
                                        onClick={() => {
                                            setPayAmount(null);
                                            setPaying(vendor);
                                        }}
                                        className="h-11 flex-1 rounded-xl px-5 font-bold sm:flex-none"
                                    >
                                        <ArrowUpRight />
                                        {t('Pay')}
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>

            {/* 2. Payments made */}
            <RangeFilter
                from={filters.from}
                to={filters.to}
                today={today}
                url={(range) => vendorsUrl(filters, range)}
            />

            <GuaranteeClaims
                items={claims}
                onCorrect={setFinishing}
                onPay={(item) => {
                    setPayAmount(item.payable_amount);
                    setPaying(
                        vendors.find((v) => v.id === item.vendor.id) ?? null,
                    );
                }}
            />

            <Panel>
                <PanelHeader
                    title={t('Payments made')}
                    description={t(':amount paid for :range', {
                        amount: formatRupees(summary.paid),
                        range: rangeLabel(filters.from, filters.to),
                    })}
                />
                <div className="flex flex-wrap items-center gap-3 p-4 sm:px-6">
                    <SearchBox
                        key={filters.q}
                        value={filters.q}
                        url={(value) => vendorsUrl(filters, { q: value })}
                        placeholder={t('Search: vendor, reference or note')}
                        className="flex-1 basis-64"
                    />
                    <Select
                        value={filters.vendor ? String(filters.vendor) : 'all'}
                        onValueChange={(value) =>
                            router.get(
                                vendorsUrl(filters, {
                                    vendor:
                                        value === 'all' ? null : Number(value),
                                }),
                                {},
                                { preserveState: true, preserveScroll: true },
                            )
                        }
                    >
                        <SelectTrigger
                            className="h-11 w-full rounded-xl sm:w-56"
                            aria-label={t('Vendor')}
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">
                                {t('All vendors')}
                            </SelectItem>
                            {vendorOptions.map((v) => (
                                <SelectItem key={v.value} value={v.value}>
                                    {v.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select
                        value={filters.method}
                        onValueChange={(method) =>
                            router.get(
                                vendorsUrl(filters, { method }),
                                {},
                                { preserveState: true, preserveScroll: true },
                            )
                        }
                    >
                        <SelectTrigger
                            className="h-11 w-full rounded-xl sm:w-48"
                            aria-label={t('Paid by')}
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">
                                {t('Any method')}
                            </SelectItem>
                            {methods.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                    {t(m.label)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {payments.data.length === 0 ? (
                    <EmptyState
                        icon={ArrowUpRight}
                        title={t('No payments made')}
                        description={t('Try other dates or filters.')}
                        className="mx-4 mb-6 sm:mx-6"
                    />
                ) : (
                    <ul className="divide-y border-t">
                        {payments.data.map((p) => {
                            const Icon = methodIcon[p.method] ?? Banknote;

                            return (
                                <li
                                    key={p.id}
                                    className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-4 sm:px-6"
                                >
                                    <div className="min-w-0 flex-1 basis-64">
                                        <p className="flex flex-wrap items-center gap-x-2 font-bold">
                                            {p.vendor?.name ?? t('Vendor')}
                                            <span className="text-xs font-medium text-muted-foreground">
                                                {formatDate(p.paid_on)}
                                            </span>
                                        </p>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                            <Pill
                                                tone="good"
                                                icon={CheckCircle2}
                                            >
                                                {t('Paid')}
                                            </Pill>
                                            <Pill tone="muted" icon={Icon}>
                                                {t(p.method_label)}
                                            </Pill>
                                            {p.reference && (
                                                <span className="inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-xs font-semibold tabular-nums">
                                                    <Hash
                                                        className="size-3 text-muted-foreground"
                                                        aria-label={t(
                                                            'Reference',
                                                        )}
                                                    />
                                                    {p.reference}
                                                </span>
                                            )}
                                            {p.created_by && (
                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                                                    <UserRound
                                                        className="size-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    {t('By :name', {
                                                        name: p.created_by.name,
                                                    })}
                                                </span>
                                            )}
                                        </div>
                                        {p.note && (
                                            <p className="mt-1.5 text-xs text-muted-foreground italic">
                                                {p.note}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <p className="text-lg font-bold tabular-nums">
                                            {formatRupees(p.amount)}
                                        </p>
                                        {can.admin && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setRemoving(p)}
                                                className="h-9 rounded-lg text-muted-foreground hover:text-destructive"
                                            >
                                                <Trash2 />
                                                <span className="sr-only">
                                                    {t('Remove')}
                                                </span>
                                            </Button>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}

                <Pager page={payments} noun={t('payments')} />
            </Panel>

            <PayVendorDialog
                vendor={paying}
                amount={payAmount}
                onClose={() => setPaying(null)}
                today={today}
                methods={methods}
            />

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t('Remove this payment?')}
                description={
                    removing
                        ? t(
                              ':amount to :name will be removed. This money will be payable again.',
                              {
                                  amount: formatRupees(removing.amount),
                                  name: removing.vendor?.name ?? '',
                              },
                          )
                        : ''
                }
                action={
                    removing
                        ? VendorPaymentController.destroy.form(removing.id)
                        : null
                }
                submitLabel={t('Remove payment')}
                destructive
                formKey={removing?.id}
            />
        </Page>
    );
}

/** "Pay vendor": amount with quick buttons, date, method and reference. */
function PayVendorDialog({
    vendor,
    amount,
    onClose,
    today,
    methods,
}: {
    vendor: VendorRow | null;
    /** Filled in already, and can be changed. */
    amount: number | null;
    onClose: () => void;
    today: string;
    methods: Option[];
}) {
    return (
        <FormDialog
            open={vendor !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Pay vendor')}
            description={
                vendor
                    ? vendor.balance > 0
                        ? t(':name · payable :balance', {
                              name: vendor.name,
                              balance: formatRupees(vendor.balance),
                          })
                        : t(':name · nothing to pay right now', {
                              name: vendor.name,
                          })
                    : ''
            }
            action={
                vendor ? VendorPaymentController.store.form(vendor.id) : null
            }
            submitLabel={t('Save payment')}
            formKey={vendor?.id}
        >
            {(errors) =>
                vendor && (
                    <PayVendorFields
                        vendor={vendor}
                        start={amount}
                        today={today}
                        methods={methods}
                        errors={errors}
                    />
                )
            }
        </FormDialog>
    );
}

function PayVendorFields({
    vendor,
    start,
    today,
    methods,
    errors,
}: {
    vendor: VendorRow;
    start: number | null;
    today: string;
    methods: Option[];
    errors: Record<string, string>;
}) {
    const [amount, setAmount] = useState(start ? String(start) : '');
    const [method, setMethod] = useState('cash');
    const owed = Math.max(0, vendor.balance);
    const typed = Number(amount);
    const paying = amount !== '' && Number.isFinite(typed) ? typed : 0;
    const left = Math.round((vendor.balance - paying) * 100) / 100;

    return (
        <>
            <Field
                label={t('Money paid')}
                htmlFor="vendor-pay-amount"
                error={errors.amount}
            >
                <div className="relative">
                    <RupeePrefix />
                    <Input
                        id="vendor-pay-amount"
                        name="amount"
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        required
                        autoFocus
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0"
                        className={cn(
                            moneyInputClass,
                            'h-14 text-2xl md:text-2xl',
                        )}
                    />
                </div>
                {owed > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                        {[
                            { label: t('Full amount'), value: owed },
                            { label: t('Half'), value: Math.round(owed / 2) },
                        ].map((quick) => (
                            <Button
                                key={quick.label}
                                type="button"
                                variant="outline"
                                onClick={() => setAmount(String(quick.value))}
                                className="h-auto min-h-11 flex-col gap-0 rounded-xl py-1.5 font-semibold"
                            >
                                <span>{quick.label}</span>
                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                    {formatRupees(quick.value)}
                                </span>
                            </Button>
                        ))}
                    </div>
                )}
            </Field>

            <div
                className="flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3"
                aria-live="polite"
            >
                <span className="text-sm font-semibold text-muted-foreground">
                    {t('After this payment')}
                </span>
                {left > 0 ? (
                    <span className="text-lg font-bold text-status-critical-text tabular-nums">
                        {t('Still payable :amount', {
                            amount: formatRupees(left),
                        })}
                    </span>
                ) : left < 0 ? (
                    <span className="text-lg font-bold text-status-good-text tabular-nums">
                        {t(':left advance', { left: formatRupees(-left) })}
                    </span>
                ) : (
                    <span className="text-lg font-bold text-status-good-text">
                        {t('Nothing left to pay')}
                    </span>
                )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Date')}
                    htmlFor="vendor-pay-date"
                    error={errors.paid_on}
                >
                    <Input
                        id="vendor-pay-date"
                        name="paid_on"
                        type="date"
                        required
                        defaultValue={today}
                        max={today}
                        className="h-12"
                    />
                </Field>
                <Field label={t('Paid by')} error={errors.method}>
                    <Select
                        name="method"
                        value={method}
                        onValueChange={setMethod}
                    >
                        <SelectTrigger className="h-12 w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {payable(methods).map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                    {t(m.label)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
            </div>

            {method !== 'cash' && (
                <Field
                    label={
                        method === 'cheque'
                            ? t('Cheque number')
                            : t('Transaction ID')
                    }
                    htmlFor="vendor-pay-reference"
                    error={errors.reference}
                    optional
                >
                    <Input
                        id="vendor-pay-reference"
                        name="reference"
                        maxLength={100}
                        className="h-12"
                    />
                </Field>
            )}

            <Field
                label={t('Note')}
                htmlFor="vendor-pay-note"
                error={errors.note}
                optional
            >
                <Input
                    id="vendor-pay-note"
                    name="note"
                    maxLength={500}
                    placeholder={t('e.g. Who took the money')}
                    className="h-12"
                />
            </Field>
        </>
    );
}

VendorPayments.layout = {
    breadcrumbs: [
        { title: t('Payments'), href: paymentsIndex() },
        { title: t('Pay vendors'), href: vendorPaymentsIndex() },
    ],
};
