import { Link } from '@inertiajs/react';
import {
    Check,
    CheckCircle2,
    ChevronRight,
    MapPin,
    Plus,
    Search,
    Store,
    Truck,
    X,
} from 'lucide-react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import {
    EmptyState,
    Field,
    FormDialog,
    QuantityInput,
    Segmented,
    TypeBadge,
    TypePicker,
} from '@/components/app';
import { GuaranteeToggle } from '@/components/purchasing/guarantee';
import { RateInput } from '@/components/purchasing/rate-input';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { VendorKindPill } from '@/components/purchasing/vendor-kind';
import { RichText } from '@/components/rich-text';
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
import { tripLabel } from '@/lib/trips';
import {
    farmText,
    formatQty,
    formatQtyLong,
    formatTradeRate,
    POULTRY,
    POULTRY_TYPES,
    rateSuffix,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as vendorsIndex } from '@/routes/vendors';
import type { Pickup, Rate, Trip, VendorOption } from '@/types/app';

/** Per poultry type: what customers ordered against what is planned and in stock. */
/** auto: use warehouse stock first · skip: buy everything fresh · custom: use only part. */
export type StockMode = 'auto' | 'skip' | 'custom';

export type PlanNeed = {
    poultry_type: PoultryType;
    ordered: number;
    planned: number;
    collected: number;
    in_warehouse: number;
    stock_mode: StockMode;
    /** With "custom": how much the person chose to take from the warehouse. */
    stock_use: number | null;
    /** What the plan really takes from the warehouse after that choice. */
    from_stock: number;
    /** Extra to buy and keep in the warehouse. */
    for_stock: number;
};

/**
 * How much still has to be bought: the customer orders, less what comes
 * from the warehouse, plus any extra for the warehouse, less what is planned.
 */
export function stillNeeded(need: PlanNeed | undefined): number {
    if (!need) {
        return 0;
    }

    return Math.max(
        0,
        Math.round(
            (need.ordered - need.from_stock + need.for_stock - need.planned) *
                100,
        ) / 100,
    );
}

/** A rate from today's list, or any vendor with a rate typed by hand. */
type Choice = { mode: 'rate'; rateId: number } | { mode: 'other' };

const typeOrder = POULTRY_TYPES.map((p) => p.value);

/**
 * "Add vendor to plan", in two steps:
 *   1. pick one of today's rates (vendor, type and rate come with it) or any
 *      other vendor, with a search and a type filter;
 *   2. say how much to buy, at what rate, and who collects it.
 *
 * Give it a new `key` every time it is opened so it starts empty.
 */
export function PlanAddDialog({
    open,
    onOpenChange,
    date,
    rates,
    vendors,
    trips,
    needs,
    items,
    initialRateId = null,
    initialType = null,
    initialQuantity = null,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    date: string;
    rates: Rate[];
    vendors: VendorOption[];
    trips: Trip[];
    needs: PlanNeed[];
    /** What is already in the plan, to mark those vendors. */
    items: Pickup[];
    /** Open with this rate already picked. */
    initialRateId?: number | null;
    /** Open the list filtered to this type. */
    initialType?: PoultryType | null;
    /** Buy this much of `initialType` (e.g. what a vendor was short). */
    initialQuantity?: number | null;
}) {
    const neededFor = (type: PoultryType) =>
        initialQuantity && type === initialType
            ? initialQuantity
            : stillNeeded(needs.find((n) => n.poultry_type === type)) || null;

    const startRate = rates.find((r) => r.id === initialRateId);

    const [choice, setChoice] = useState<Choice | null>(
        startRate
            ? { mode: 'rate', rateId: startRate.id }
            : rates.length === 0
              ? { mode: 'other' }
              : null,
    );
    const [query, setQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState<PoultryType | 'all'>(
        initialType ?? 'all',
    );
    const [otherType, setOtherType] = useState<PoultryType>(
        initialType ?? 'broiler',
    );
    const [quantity, setQuantity] = useState<number | null>(
        neededFor(startRate?.poultry_type ?? initialType ?? 'broiler'),
    );
    /** Bumped to refill the quantity box ("Use still needed"). */
    const [fill, setFill] = useState(0);
    const [rate, setRate] = useState<number | null>(startRate?.rate ?? null);
    // No driver to start with: the office gives the pickup to a driver itself.
    const [tripId, setTripId] = useState('');

    const picked =
        choice?.mode === 'rate'
            ? rates.find((r) => r.id === choice.rateId)
            : undefined;
    const type: PoultryType = picked?.poultry_type ?? otherType;
    const needed = neededFor(type);

    const inPlan = (r: Rate) =>
        items.some(
            (i) =>
                i.status !== 'cancelled' &&
                i.vendor.id === r.vendor.id &&
                i.poultry_type === r.poultry_type,
        );

    // The lowest rate of each type, to mark the cheapest vendor.
    const cheapest = new Map<PoultryType, number>();

    for (const r of rates) {
        const low = cheapest.get(r.poultry_type);

        if (low === undefined || r.rate < low) {
            cheapest.set(r.poultry_type, r.rate);
        }
    }

    const needle = query.trim().toLowerCase();

    // Chosen vendors first, then by type, cheapest first within a type.
    const list = rates
        .filter(
            (r) =>
                (typeFilter === 'all' || r.poultry_type === typeFilter) &&
                (needle === '' ||
                    [r.vendor.name, r.vendor.location, r.farm?.name]
                        .filter(Boolean)
                        .some((text) => text!.toLowerCase().includes(needle))),
        )
        .sort(
            (a, b) =>
                Number(b.is_selected) - Number(a.is_selected) ||
                typeOrder.indexOf(a.poultry_type) -
                    typeOrder.indexOf(b.poultry_type) ||
                a.rate - b.rate,
        );

    const typesWithRates = POULTRY_TYPES.filter((p) =>
        rates.some((r) => r.poultry_type === p.value),
    );

    const pickRate = (r: Rate) => {
        setChoice({ mode: 'rate', rateId: r.id });
        setRate(r.rate);
        setQuantity(neededFor(r.poultry_type));
    };

    const pickOther = () => {
        const start = typeFilter === 'all' ? otherType : typeFilter;
        setChoice({ mode: 'other' });
        setOtherType(start);
        setRate(null);
        setQuantity(neededFor(start));
    };

    const changeOtherType = (next: PoultryType) => {
        setOtherType(next);
        setQuantity(neededFor(next));
        setFill((n) => n + 1);
    };

    const useNeeded = () => {
        setQuantity(needed);
        setFill((n) => n + 1);
    };

    const cost = (quantity ?? 0) * (rate ?? 0);
    const noVendors = vendors.length === 0 && rates.length === 0;
    const step = choice === null ? 1 : 2;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Add vendor to plan')}
            description={<Steps step={step} />}
            action={PurchasePlanController.storeItem.form()}
            submitLabel={t('Add to plan')}
            canSubmit={choice !== null && !noVendors}
            wide
        >
            {(errors) => (
                <>
                    <input type="hidden" name="plan_date" value={date} />

                    {noVendors ? (
                        <EmptyState
                            icon={Store}
                            title={t('Add a vendor first')}
                            description={t(
                                'Then you can put them in the plan.',
                            )}
                            action={
                                <Button asChild className="h-11 rounded-xl">
                                    <Link href={vendorsIndex()}>
                                        {t('Go to vendors')}
                                    </Link>
                                </Button>
                            }
                        />
                    ) : choice === null ? (
                        /* Step 1: who */
                        <div className="grid gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative min-w-44 flex-1">
                                    <Search
                                        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        type="search"
                                        value={query}
                                        onChange={(e) =>
                                            setQuery(e.target.value)
                                        }
                                        placeholder={t('Search vendors')}
                                        aria-label={t('Search vendors')}
                                        autoFocus
                                        className="h-10 rounded-xl ps-9 pe-9 [&::-webkit-search-cancel-button]:hidden"
                                    />
                                    {query && (
                                        <button
                                            type="button"
                                            onClick={() => setQuery('')}
                                            className="absolute end-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                                            aria-label={t('Clear search')}
                                        >
                                            <X className="size-3.5" />
                                        </button>
                                    )}
                                </div>
                                {typesWithRates.length > 1 && (
                                    <Segmented
                                        label={t('Filter by type')}
                                        value={typeFilter}
                                        onChange={setTypeFilter}
                                        className="overflow-x-auto"
                                        options={[
                                            {
                                                value: 'all',
                                                label: t('All'),
                                            },
                                            ...typesWithRates.map((p) => ({
                                                value: p.value,
                                                label: p.label,
                                                dot: p.dot,
                                            })),
                                        ]}
                                    />
                                )}
                            </div>

                            <div className="-mx-1 grid max-h-[50svh] gap-1.5 overflow-y-auto px-1 py-0.5">
                                {list.length === 0 && (
                                    <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                                        {rates.length === 0
                                            ? t(
                                                  'No vendor rates for this day yet',
                                              )
                                            : t(
                                                  'No vendor matches your search.',
                                              )}
                                    </p>
                                )}
                                {list.map((r) => (
                                    <RateOption
                                        key={r.id}
                                        rate={r}
                                        cheapest={
                                            cheapest.get(r.poultry_type) ===
                                                r.rate &&
                                            rates.filter(
                                                (o) =>
                                                    o.poultry_type ===
                                                    r.poultry_type,
                                            ).length > 1
                                        }
                                        inPlan={inPlan(r)}
                                        onPick={() => pickRate(r)}
                                    />
                                ))}
                            </div>

                            {vendors.length > 0 && (
                                <button
                                    type="button"
                                    onClick={pickOther}
                                    className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-dashed px-4 py-2 text-start text-sm font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.03] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                                >
                                    <span className="flex size-8 items-center justify-center rounded-full bg-muted">
                                        <Plus className="size-4" />
                                    </span>
                                    {t(
                                        'Another vendor (type the rate yourself)',
                                    )}
                                </button>
                            )}
                        </div>
                    ) : (
                        /* Step 2: how much */
                        <>
                            {picked ? (
                                <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 p-3 ps-4">
                                    <input
                                        type="hidden"
                                        name="vendor_id"
                                        value={picked.vendor.id}
                                    />
                                    <input
                                        type="hidden"
                                        name="poultry_type"
                                        value={picked.poultry_type}
                                    />
                                    <VendorAvatar
                                        name={picked.vendor.name}
                                        className="size-11"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-bold">
                                            {picked.vendor.name}
                                        </p>
                                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums">
                                            <TypeBadge
                                                type={picked.poultry_type}
                                            />
                                            {formatTradeRate(
                                                picked.poultry_type,
                                                picked.rate,
                                            )}
                                            <span className="-ms-1.5 text-xs font-medium text-muted-foreground">
                                                {rateSuffix(
                                                    picked.poultry_type,
                                                )}
                                            </span>
                                        </p>
                                        {farmText(picked.farm) && (
                                            <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground">
                                                <MapPin
                                                    className="size-3.5 shrink-0 text-brand-orange"
                                                    aria-hidden="true"
                                                />
                                                {farmText(picked.farm)}
                                            </p>
                                        )}
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => setChoice(null)}
                                        className="h-10 rounded-xl font-semibold text-primary"
                                    >
                                        {t('Change')}
                                    </Button>
                                </div>
                            ) : (
                                <>
                                    <Field
                                        label={t('Vendor')}
                                        htmlFor="plan-vendor"
                                        error={errors.vendor_id}
                                    >
                                        <Select name="vendor_id" required>
                                            <SelectTrigger
                                                id="plan-vendor"
                                                className="w-full rounded-xl data-[size=default]:h-12"
                                            >
                                                <SelectValue
                                                    placeholder={t(
                                                        'Choose a vendor',
                                                    )}
                                                />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {vendors.map((v) => (
                                                    <SelectItem
                                                        key={v.id}
                                                        value={String(v.id)}
                                                    >
                                                        {v.name}
                                                        {v.kind === 'broker' &&
                                                            ` (${t('broker')})`}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </Field>
                                    <Field
                                        label={t('What to buy')}
                                        error={errors.poultry_type}
                                    >
                                        <TypePicker
                                            name="poultry_type"
                                            value={otherType}
                                            onChange={changeOtherType}
                                        />
                                    </Field>
                                    {rates.length > 0 && (
                                        <Button
                                            type="button"
                                            variant="link"
                                            onClick={() => setChoice(null)}
                                            className="-mt-2 h-auto justify-self-start p-0 text-sm font-semibold"
                                        >
                                            {t("Back to today's rates")}
                                        </Button>
                                    )}
                                </>
                            )}

                            {needed && (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-status-warning/[0.1] px-4 py-2.5 text-sm">
                                    <span className="font-medium text-status-warning-text">
                                        {t(
                                            initialQuantity &&
                                                type === initialType
                                                ? 'Short from an earlier pickup: :needed'
                                                : 'Still needed for customer orders: :needed',
                                            {
                                                needed: formatQtyLong(
                                                    type,
                                                    needed,
                                                ),
                                            },
                                        )}
                                    </span>
                                    {quantity !== needed && (
                                        <button
                                            type="button"
                                            onClick={useNeeded}
                                            className="rounded-full bg-card px-3 py-1 text-xs font-bold shadow-xs transition-colors hover:bg-muted"
                                        >
                                            {t('Use :quantity', {
                                                quantity: formatQty(
                                                    type,
                                                    needed,
                                                ),
                                            })}
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="grid gap-5">
                                <Field
                                    label={t('How much to buy')}
                                    htmlFor="plan-quantity"
                                    error={errors.quantity ?? errors.unit}
                                >
                                    <QuantityInput
                                        key={`${picked?.id ?? 'other'}-${type}-${fill}`}
                                        id="plan-quantity"
                                        type={type}
                                        defaultValue={quantity}
                                        onChange={setQuantity}
                                        autoFocus
                                    />
                                </Field>

                                <Field
                                    label={t('Rate')}
                                    htmlFor="plan-rate"
                                    error={errors.rate}
                                    optional={!picked}
                                    hint={
                                        picked
                                            ? undefined
                                            : t(
                                                  "Leave empty to use the vendor's rate for this day.",
                                              )
                                    }
                                >
                                    <RateInput
                                        key={`${picked?.id ?? 'other'}-${type}`}
                                        id="plan-rate"
                                        type={type}
                                        submitBase
                                        required={picked !== undefined}
                                        defaultValue={picked?.rate}
                                        onChange={setRate}
                                    />
                                </Field>
                            </div>

                            <GuaranteeToggle />

                            <div className="grid gap-5 sm:grid-cols-2">
                                <Field
                                    label={t('Driver who collects it')}
                                    error={errors.trip_id}
                                    optional
                                    hint={
                                        trips.length === 0 ? (
                                            <RichText
                                                text={t(
                                                    'There is no trip for this day yet. You can give it to a driver later, or [make a trip].',
                                                )}
                                                link={(label) => (
                                                    <Link
                                                        href={assignmentsIndex.url(
                                                            {
                                                                query: {
                                                                    date,
                                                                },
                                                            },
                                                        )}
                                                        className="font-semibold text-foreground underline underline-offset-4"
                                                    >
                                                        {label}
                                                    </Link>
                                                )}
                                            />
                                        ) : undefined
                                    }
                                >
                                    <input
                                        type="hidden"
                                        name="trip_id"
                                        value={tripId}
                                    />
                                    <Select
                                        value={tripId || 'none'}
                                        onValueChange={(v) =>
                                            setTripId(v === 'none' ? '' : v)
                                        }
                                        disabled={trips.length === 0}
                                    >
                                        <SelectTrigger
                                            className="w-full rounded-xl data-[size=default]:h-12"
                                            aria-label={t('Driver')}
                                        >
                                            <span className="flex min-w-0 items-center gap-2">
                                                <Truck
                                                    className="size-4 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <SelectValue />
                                            </span>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                {t('No driver yet')}
                                            </SelectItem>
                                            {trips.map((trip) => (
                                                <SelectItem
                                                    key={trip.id}
                                                    value={String(trip.id)}
                                                >
                                                    {tripLabel(trip, date)}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </Field>

                                <Field
                                    label={t('Note')}
                                    htmlFor="plan-note"
                                    error={errors.note}
                                    optional
                                >
                                    <Input
                                        id="plan-note"
                                        name="note"
                                        maxLength={500}
                                        placeholder={t(
                                            'e.g. Collect before 6 am',
                                        )}
                                        className="h-12 rounded-xl"
                                    />
                                </Field>
                            </div>

                            <div className="flex items-center justify-between gap-4 rounded-2xl bg-primary/[0.06] px-5 py-4">
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold">
                                        {t('Expected cost')}
                                    </p>
                                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                                        {quantity && rate
                                            ? `${formatQty(type, quantity)} × ${formatTradeRate(type, rate)}${rateSuffix(type)}`
                                            : t(
                                                  'Enter the quantity and rate to see the cost.',
                                              )}
                                    </p>
                                </div>
                                <span className="shrink-0 text-2xl font-bold text-primary tabular-nums">
                                    {cost > 0
                                        ? formatRupees(Math.round(cost))
                                        : '—'}
                                </span>
                            </div>
                        </>
                    )}
                </>
            )}
        </FormDialog>
    );
}

/** "① Vendor — ② Details" under the dialog title. */
function Steps({ step }: { step: 1 | 2 }) {
    const steps = [t('Choose vendor'), t('Quantity and driver')];

    return (
        <span className="mt-1 flex items-center gap-2">
            {steps.map((label, i) => {
                const number = i + 1;
                const done = step > number;
                const current = step === number;

                return (
                    <span key={label} className="flex items-center gap-2">
                        {i > 0 && (
                            <span
                                className={cn(
                                    'h-px w-6 sm:w-10',
                                    done || current
                                        ? 'bg-primary/50'
                                        : 'bg-border',
                                )}
                                aria-hidden="true"
                            />
                        )}
                        <span
                            className={cn(
                                'flex size-5 items-center justify-center rounded-full text-[11px] font-bold',
                                done
                                    ? 'bg-status-good text-white'
                                    : current
                                      ? 'bg-primary text-primary-foreground'
                                      : 'bg-muted text-muted-foreground',
                            )}
                        >
                            {done ? (
                                <Check
                                    className="size-3"
                                    strokeWidth={3}
                                    aria-hidden="true"
                                />
                            ) : (
                                number
                            )}
                        </span>
                        <span
                            className={cn(
                                'text-xs font-semibold',
                                current ? 'text-foreground' : '',
                            )}
                        >
                            {label}
                        </span>
                    </span>
                );
            })}
        </span>
    );
}

/** One of today's rates in the "who" list. */
function RateOption({
    rate: r,
    cheapest,
    inPlan,
    onPick,
}: {
    rate: Rate;
    cheapest: boolean;
    inPlan: boolean;
    onPick: () => void;
}) {
    const farm = farmText(r.farm);

    return (
        <button
            type="button"
            onClick={onPick}
            className={cn(
                'group flex min-h-16 items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-all hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                r.is_selected
                    ? 'border-status-good/50 bg-status-good/[0.04]'
                    : 'bg-card',
            )}
        >
            <VendorAvatar name={r.vendor.name} />
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-bold">{r.vendor.name}</span>
                    <VendorKindPill kind={r.vendor.kind} brokerOnly />
                    {r.is_selected && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-status-good-text">
                            <CheckCircle2
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {t('Chosen')}
                        </span>
                    )}
                    {inPlan && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                            {t('In the plan')}
                        </span>
                    )}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                        className={cn(
                            'size-1.5 shrink-0 rounded-full',
                            POULTRY[r.poultry_type].dot,
                        )}
                        aria-hidden="true"
                    />
                    <span className="shrink-0 font-semibold">
                        {POULTRY[r.poultry_type].label}
                    </span>
                    {(farm ?? r.vendor.location) && (
                        <span className="truncate">
                            · {farm ?? r.vendor.location}
                        </span>
                    )}
                </span>
            </span>
            <span className="shrink-0 text-end">
                <span className="block text-base font-bold tabular-nums">
                    {formatTradeRate(r.poultry_type, r.rate)}
                    <span className="text-xs font-medium text-muted-foreground">
                        {rateSuffix(r.poultry_type)}
                    </span>
                </span>
                {cheapest && (
                    <span className="mt-0.5 inline-block rounded-full bg-status-good/12 px-2 py-0.5 text-[11px] font-bold text-status-good-text">
                        {t('Cheapest')}
                    </span>
                )}
            </span>
            <ChevronRight
                className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                aria-hidden="true"
            />
        </button>
    );
}
