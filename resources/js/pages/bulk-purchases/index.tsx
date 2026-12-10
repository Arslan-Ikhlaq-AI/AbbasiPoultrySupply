import { Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    PackagePlus,
    Pencil,
    Plus,
    Store,
    Trash2,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import BulkPurchaseController from '@/actions/App/Http/Controllers/BulkPurchaseController';
import {
    EmptyState,
    Field,
    FormDialog,
    Page,
    QuantityInput,
    Segmented,
    TypeBadge,
    TypePicker,
} from '@/components/app';
import { VendorKindPill } from '@/components/purchasing/vendor-kind';
import { RateInput } from '@/components/purchasing/rate-input';
import { lastDays, RangeFilter } from '@/components/reports/range-filter';
import {
    Empty,
    num,
    Section,
    tableClass,
    td,
    th,
    theadClass,
} from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatDayShort, formatRate, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatQty,
    formatQtyLong,
    POULTRY,
    POULTRY_TYPES,
    rateSuffix,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as bulkPurchasesIndex } from '@/routes/bulk-purchases';
import { index as vendorsIndex } from '@/routes/vendors';
import type { Purchase, VendorOption } from '@/types/app';

type TypeTotal = {
    poultry_type: PoultryType;
    purchases: number;
    bought: number;
    received: number;
    short: number;
    amount: number;
    average_rate: number | null;
};

type Filters = {
    from: string;
    to: string;
    type: PoultryType | null;
    vendor: number | null;
};

type Props = {
    today: string;
    filters: Filters;
    /** The purchases matching the filters, newest first. */
    purchases: Purchase[];
    shown: number;
    vendors: VendorOption[];
    /** Every vendor bought from before, for the filter. */
    vendorFilter: { id: number; name: string }[];
    totals: { purchases: number; amount: number; types: TypeTotal[] };
    stock: { poultry_type: PoultryType; in_warehouse: number }[];
};

const bodyRow = 'border-b last:border-b-0';

export default function BulkPurchases({
    today,
    filters,
    purchases,
    shown,
    vendors,
    vendorFilter,
    totals,
    stock,
}: Props) {
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState<Purchase | null>(null);
    const [removing, setRemoving] = useState<Purchase | null>(null);

    const query = (next: Partial<Filters>) => {
        const merged = { ...filters, ...next };

        return {
            from: merged.from,
            to: merged.to,
            ...(merged.type ? { type: merged.type } : {}),
            ...(merged.vendor ? { vendor: String(merged.vendor) } : {}),
        };
    };
    const filter = (next: Partial<Filters>) =>
        router.get(
            bulkPurchasesIndex.url({ query: query(next) }),
            {},
            { preserveScroll: true, preserveState: true },
        );

    const short = totals.types.reduce(
        (any, row) => any || row.short > 0,
        false,
    );

    return (
        <Page
            eyebrow={t('Stock')}
            title={t('Bulk purchase')}
            description={t(
                'For special days like Ramadan: buy straight into the warehouse. Nothing here is delivered to a customer.',
            )}
            actions={
                <Button
                    onClick={() => setAdding(true)}
                    className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                >
                    <Plus />
                    {t('New purchase')}
                </Button>
            }
        >
            {/* What is in the warehouse now + spend in these days */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {stock.map((s) => {
                    const info = POULTRY[s.poultry_type];
                    const Icon = info.icon;

                    return (
                        <div
                            key={s.poultry_type}
                            className="flex items-center gap-3 rounded-2xl border bg-card p-4"
                        >
                            <span
                                className={cn(
                                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                                    info.chip,
                                )}
                            >
                                <Icon className="size-5" aria-hidden="true" />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-xs font-semibold text-muted-foreground">
                                    {t(':label in warehouse', {
                                        label: info.label,
                                    })}
                                </span>
                                <span className="block text-lg leading-tight font-bold tabular-nums">
                                    {formatQtyLong(
                                        s.poultry_type,
                                        s.in_warehouse,
                                    )}
                                </span>
                            </span>
                        </div>
                    );
                })}
                <div className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/[0.04] p-4">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Wallet className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                        <span className="block text-xs font-semibold text-muted-foreground">
                            {t('Spent in these days')}
                        </span>
                        <span className="block text-lg leading-tight font-bold tabular-nums">
                            {formatRupees(totals.amount)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                            {totals.purchases === 1
                                ? t('1 purchase')
                                : t(':count purchases', {
                                      count: totals.purchases,
                                  })}
                        </span>
                    </span>
                </div>
            </div>

            <RangeFilter
                from={filters.from}
                to={filters.to}
                today={today}
                presets={[
                    {
                        label: t('Last 30 days'),
                        from: lastDays(today, 30),
                        to: today,
                    },
                ]}
                url={(range) => bulkPurchasesIndex.url({ query: query(range) })}
            />

            <div className="flex flex-wrap items-center gap-3">
                <Segmented
                    label={t('Poultry type')}
                    value={filters.type ?? 'all'}
                    onChange={(next) =>
                        filter({ type: next === 'all' ? null : next })
                    }
                    options={[
                        { value: 'all' as const, label: t('All types') },
                        ...POULTRY_TYPES.map((p) => ({
                            value: p.value,
                            label: p.label,
                            icon: p.icon,
                        })),
                    ]}
                />
                {vendorFilter.length > 0 && (
                    <Select
                        value={filters.vendor ? String(filters.vendor) : 'all'}
                        onValueChange={(v) =>
                            filter({ vendor: v === 'all' ? null : Number(v) })
                        }
                    >
                        <SelectTrigger
                            className="h-10 w-56 rounded-xl bg-card"
                            aria-label={t('Vendor')}
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">
                                {t('All vendors')}
                            </SelectItem>
                            {vendorFilter.map((v) => (
                                <SelectItem key={v.id} value={String(v.id)}>
                                    {v.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>

            {/* Totals per type */}
            {totals.purchases > 0 && (
                <Section
                    title={t('Totals by type')}
                    description={
                        short
                            ? t(
                                  'Short on arrival is what was paid for but died or went missing on the way. It is recorded as a loss.',
                              )
                            : t('Everything bought arrived in full.')
                    }
                >
                    <div className="overflow-x-auto">
                        <table className={tableClass}>
                            <thead className={theadClass}>
                                <tr>
                                    <th className={th}>{t('Type')}</th>
                                    <th className={cn(th, num)}>
                                        {t('Purchases')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Bought')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Arrived')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Short on arrival')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Average rate')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Amount')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {totals.types
                                    .filter((row) => row.purchases > 0)
                                    .map((row) => (
                                        <tr
                                            key={row.poultry_type}
                                            className={bodyRow}
                                        >
                                            <td className={td}>
                                                <TypeBadge
                                                    type={row.poultry_type}
                                                />
                                            </td>
                                            <td className={cn(td, num)}>
                                                {row.purchases}
                                            </td>
                                            <td className={cn(td, num)}>
                                                {formatQty(
                                                    row.poultry_type,
                                                    row.bought,
                                                )}
                                            </td>
                                            <td className={cn(td, num)}>
                                                {formatQty(
                                                    row.poultry_type,
                                                    row.received,
                                                )}
                                            </td>
                                            <td
                                                className={cn(
                                                    td,
                                                    num,
                                                    row.short > 0
                                                        ? 'font-semibold text-status-critical-text'
                                                        : 'text-muted-foreground',
                                                )}
                                            >
                                                {row.short > 0
                                                    ? formatQty(
                                                          row.poultry_type,
                                                          row.short,
                                                      )
                                                    : '—'}
                                            </td>
                                            <td className={cn(td, num)}>
                                                {row.average_rate === null
                                                    ? '—'
                                                    : `${formatRate(row.average_rate)}${rateSuffix(row.poultry_type)}`}
                                            </td>
                                            <td
                                                className={cn(
                                                    td,
                                                    num,
                                                    'font-bold',
                                                )}
                                            >
                                                {formatRupees(row.amount)}
                                            </td>
                                        </tr>
                                    ))}
                            </tbody>
                            <tfoot>
                                <tr className="border-t-2 font-bold">
                                    <td className={td}>{t('Total')}</td>
                                    <td className={cn(td, num)}>
                                        {totals.purchases}
                                    </td>
                                    <td colSpan={4} />
                                    <td className={cn(td, num)}>
                                        {formatRupees(totals.amount)}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </Section>
            )}

            <Section
                title={t('Warehouse purchases')}
                description={
                    shown < totals.purchases
                        ? t('Newest first. Showing :shown of :count.', {
                              shown,
                              count: totals.purchases,
                          })
                        : t('Newest first.')
                }
            >
                {purchases.length === 0 ? (
                    totals.purchases === 0 &&
                    !filters.type &&
                    !filters.vendor ? (
                        <EmptyState
                            icon={PackagePlus}
                            title={t('No warehouse purchases in these days')}
                            description={t(
                                'When you buy stock for the warehouse, press “New purchase” to save it.',
                            )}
                            action={
                                <Button
                                    onClick={() => setAdding(true)}
                                    className="h-11 rounded-xl px-5 font-semibold"
                                >
                                    <Plus />
                                    {t('New purchase')}
                                </Button>
                            }
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <Empty>{t('No purchases match these filters.')}</Empty>
                    )
                ) : (
                    <div className="overflow-x-auto">
                        <table className={tableClass}>
                            <thead className={theadClass}>
                                <tr>
                                    <th className={th}>{t('Day')}</th>
                                    <th className={th}>{t('Vendor')}</th>
                                    <th className={th}>{t('Type')}</th>
                                    <th className={cn(th, num)}>
                                        {t('Bought')}
                                    </th>
                                    <th className={cn(th, num)}>
                                        {t('Arrived')}
                                    </th>
                                    <th className={cn(th, num)}>{t('Rate')}</th>
                                    <th className={cn(th, num)}>
                                        {t('Amount')}
                                    </th>
                                    <th className={th}>{t('Note')}</th>
                                    <th className={th}>
                                        <span className="sr-only">
                                            {t('Actions')}
                                        </span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {purchases.map((p) => (
                                    <PurchaseRow
                                        key={p.id}
                                        purchase={p}
                                        today={today}
                                        onEdit={() => setEditing(p)}
                                        onRemove={() => setRemoving(p)}
                                    />
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Section>

            <FormDialog
                open={adding}
                onOpenChange={setAdding}
                title={t('New warehouse purchase')}
                description={t('The stock goes straight into the warehouse.')}
                action={BulkPurchaseController.store.form()}
                submitLabel={t('Save purchase')}
                canSubmit={vendors.length > 0}
                wide
            >
                {(errors) =>
                    vendors.length === 0 ? (
                        <EmptyState
                            icon={Store}
                            title={t('Add a vendor first')}
                            description={t(
                                'Then you can save what you bought from them.',
                            )}
                            action={
                                <Button asChild className="h-11 rounded-xl">
                                    <Link href={vendorsIndex()}>
                                        {t('Go to vendors')}
                                    </Link>
                                </Button>
                            }
                        />
                    ) : (
                        <PurchaseFields
                            vendors={vendors}
                            today={today}
                            errors={errors}
                        />
                    )
                }
            </FormDialog>

            <FormDialog
                open={editing !== null}
                onOpenChange={(open) => !open && setEditing(null)}
                title={t('Change purchase')}
                description={t(
                    'Fix a figure, or say how much really arrived. The warehouse stock is corrected to match.',
                )}
                action={
                    editing
                        ? BulkPurchaseController.update.form(editing.id)
                        : null
                }
                formKey={editing?.id}
                submitLabel={t('Save changes')}
                wide
            >
                {(errors) =>
                    editing && (
                        <PurchaseFields
                            vendors={vendors}
                            today={today}
                            errors={errors}
                            purchase={editing}
                        />
                    )
                }
            </FormDialog>

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t('Remove this purchase?')}
                description={
                    removing
                        ? t(
                              ':quantity of :label from :name will be taken out of the warehouse stock again.',
                              {
                                  quantity: formatQtyLong(
                                      removing.poultry_type,
                                      removing.received,
                                  ),
                                  label: POULTRY[
                                      removing.poultry_type
                                  ].label.toLowerCase(),
                                  name:
                                      removing.vendor?.name ?? t('the vendor'),
                              },
                          )
                        : ''
                }
                action={
                    removing
                        ? BulkPurchaseController.destroy.form(removing.id)
                        : null
                }
                submitLabel={t('Remove')}
                destructive
            />
        </Page>
    );
}

function PurchaseRow({
    purchase,
    today,
    onEdit,
    onRemove,
}: {
    purchase: Purchase;
    today: string;
    onEdit: () => void;
    onRemove: () => void;
}) {
    const type = purchase.poultry_type;
    const name = purchase.vendor?.name ?? t('Vendor removed');

    return (
        <tr className={cn(bodyRow, 'hover:bg-muted/30')}>
            <td className={cn(td, 'font-semibold whitespace-nowrap')}>
                {purchase.date.slice(0, 10) === today
                    ? t('Today')
                    : formatDayShort(purchase.date.slice(0, 10))}
            </td>
            <td className={td}>
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {name}
                    <VendorKindPill kind={purchase.vendor?.kind} brokerOnly />
                </span>
                {purchase.created_by && (
                    <span className="block text-xs text-muted-foreground">
                        {t('Saved by :name', {
                            name: purchase.created_by.name,
                        })}
                    </span>
                )}
            </td>
            <td className={td}>
                <TypeBadge type={type} />
            </td>
            <td className={cn(td, num)}>
                {formatQtyLong(type, purchase.quantity)}
            </td>
            <td className={cn(td, num)}>
                {purchase.short > 0 ? (
                    <span className="inline-flex flex-col items-end">
                        <span className="font-semibold">
                            {formatQty(type, purchase.received)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-critical-text">
                            <AlertTriangle
                                className="size-3"
                                aria-hidden="true"
                            />
                            {t(':quantity short', {
                                quantity: formatQty(type, purchase.short),
                            })}
                        </span>
                    </span>
                ) : (
                    <span className="inline-flex items-center gap-1 text-status-good-text">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        {t('All')}
                    </span>
                )}
            </td>
            <td className={cn(td, num)}>
                {formatRate(purchase.rate)}
                {rateSuffix(type)}
            </td>
            <td className={cn(td, num, 'font-bold')}>
                {formatRupees(Math.round(purchase.amount))}
            </td>
            <td
                className={cn(
                    td,
                    'max-w-56 text-xs text-muted-foreground italic',
                )}
            >
                {purchase.note ?? ''}
            </td>
            <td className={cn(td, 'whitespace-nowrap')}>
                <div className="flex justify-end gap-1.5">
                    <Button
                        variant="outline"
                        size="icon"
                        className="size-9 rounded-lg"
                        onClick={onEdit}
                        aria-label={t('Change purchase from :name', { name })}
                    >
                        <Pencil />
                    </Button>
                    <Button
                        variant="outline"
                        size="icon"
                        className="size-9 rounded-lg text-muted-foreground hover:text-destructive"
                        onClick={onRemove}
                        aria-label={t('Remove purchase from :name', { name })}
                    >
                        <Trash2 />
                    </Button>
                </div>
            </td>
        </tr>
    );
}

/** The purchase form: new (no `purchase`) or changing one. */
function PurchaseFields({
    vendors,
    today,
    errors,
    purchase,
}: {
    vendors: VendorOption[];
    today: string;
    errors: Record<string, string>;
    purchase?: Purchase;
}) {
    const [type, setType] = useState<PoultryType>(
        purchase?.poultry_type ?? 'broiler',
    );
    const [quantity, setQuantity] = useState<number | null>(
        purchase?.quantity ?? null,
    );
    const [received, setReceived] = useState<number | null>(
        purchase && purchase.short > 0 ? purchase.received : null,
    );
    const [rate, setRate] = useState<number | null>(purchase?.rate ?? null);
    const [allArrived, setAllArrived] = useState(
        !purchase || purchase.short === 0,
    );
    // The type the purchase was saved with: its boxes start filled in.
    const original = purchase && type === purchase.poultry_type;

    const changeType = (next: PoultryType) => {
        setType(next);
        setQuantity(null);
        setReceived(null);
        setRate(null);
    };

    // Both are in the base unit: kg x Rs per kg, or pieces x Rs per piece.
    const total = (quantity ?? 0) * (rate ?? 0);
    const lost =
        !allArrived && quantity !== null && received !== null
            ? Math.round((quantity - received) * 100) / 100
            : 0;
    // A vendor no longer active still shows when changing an old purchase.
    const options =
        purchase?.vendor && !vendors.some((v) => v.id === purchase.vendor?.id)
            ? [...vendors, purchase.vendor as VendorOption]
            : vendors;

    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Bought from')}
                    htmlFor="bulk-vendor"
                    error={errors.vendor_id}
                >
                    <Select
                        name="vendor_id"
                        required
                        defaultValue={
                            purchase?.vendor
                                ? String(purchase.vendor.id)
                                : options.length === 1
                                  ? String(options[0].id)
                                  : undefined
                        }
                    >
                        <SelectTrigger id="bulk-vendor" className="h-12 w-full">
                            <SelectValue placeholder={t('Choose a vendor')} />
                        </SelectTrigger>
                        <SelectContent>
                            {options.map((v) => (
                                <SelectItem key={v.id} value={String(v.id)}>
                                    {v.name}
                                    {v.kind === 'broker' && ` (${t('broker')})`}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
                <Field
                    label={t('Date')}
                    htmlFor="bulk-date"
                    error={errors.purchase_date}
                >
                    <Input
                        id="bulk-date"
                        name="purchase_date"
                        type="date"
                        required
                        defaultValue={purchase?.date.slice(0, 10) ?? today}
                        max={today}
                        className="h-12"
                    />
                </Field>
            </div>

            <Field label={t('What was bought')} error={errors.poultry_type}>
                <TypePicker
                    name="poultry_type"
                    value={type}
                    onChange={changeType}
                />
            </Field>

            {/* Keyed by type: the boxes start empty again when the type changes. */}
            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Quantity bought (paid for)')}
                    htmlFor="bulk-quantity"
                    error={errors.quantity ?? errors.unit}
                >
                    <QuantityInput
                        key={type}
                        id="bulk-quantity"
                        type={type}
                        defaultValue={original ? purchase.quantity : null}
                        defaultUnit={original ? 'kg' : undefined}
                        onChange={setQuantity}
                    />
                </Field>
                <Field
                    label={t('Rate')}
                    htmlFor="bulk-rate"
                    error={errors.rate ?? errors.rate_unit}
                >
                    <RateInput
                        key={type}
                        id="bulk-rate"
                        type={type}
                        defaultValue={original ? purchase.rate : null}
                        onChange={setRate}
                    />
                </Field>
            </div>

            {/* Did it all reach the warehouse? */}
            <Field
                label={t('Did everything arrive?')}
                error={errors.received_quantity ?? errors.received_unit}
            >
                <Segmented
                    label={t('Did everything arrive?')}
                    value={allArrived ? 'all' : 'short'}
                    onChange={(v) => setAllArrived(v === 'all')}
                    options={[
                        { value: 'all', label: t('Yes, all of it') },
                        {
                            value: 'short',
                            label: t('No, some died or were missing'),
                        },
                    ]}
                    className="h-12 w-full [&>button]:flex-1 [&>button]:justify-center"
                />
                {!allArrived && (
                    <div className="mt-1 grid gap-2 rounded-xl border border-status-critical/30 bg-status-critical/[0.04] p-3">
                        <label
                            htmlFor="bulk-received"
                            className="text-sm font-semibold"
                        >
                            {t('How much reached the warehouse?')}
                        </label>
                        <QuantityInput
                            key={`received-${type}`}
                            id="bulk-received"
                            type={type}
                            name="received_quantity"
                            unitName="received_unit"
                            defaultValue={
                                original && purchase.short > 0
                                    ? purchase.received
                                    : null
                            }
                            defaultUnit={original ? 'kg' : undefined}
                            onChange={setReceived}
                        />
                        <p className="text-xs text-muted-foreground">
                            {lost > 0
                                ? t(
                                      ':quantity will be recorded as a loss (short on arrival). The vendor is still paid for what was bought.',
                                      { quantity: formatQty(type, lost) },
                                  )
                                : t(
                                      'The difference is recorded as a loss. The vendor is still paid for what was bought.',
                                  )}
                        </p>
                    </div>
                )}
            </Field>

            <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3">
                <span className="text-sm font-semibold text-muted-foreground">
                    {t('Total cost')}
                </span>
                <span className="text-xl font-bold tabular-nums">
                    {total > 0 ? formatRupees(Math.round(total)) : '—'}
                </span>
            </div>

            <Field
                label={t('Note')}
                htmlFor="bulk-note"
                error={errors.note}
                optional
            >
                <Input
                    id="bulk-note"
                    name="note"
                    maxLength={500}
                    defaultValue={purchase?.note ?? ''}
                    placeholder={t('e.g. For Ramadan')}
                    className="h-12"
                />
            </Field>
        </>
    );
}

BulkPurchases.layout = {
    breadcrumbs: [{ title: t('Bulk purchase'), href: bulkPurchasesIndex() }],
};
