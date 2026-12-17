import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    ClipboardList,
    LayoutList,
    MapPin,
    MoreHorizontal,
    PackageCheck,
    PencilLine,
    Send,
    Smartphone,
    Plus,
    Search,
    SearchX,
    Sparkles,
    Trash2,
    Truck,
    Undo2,
    UserRound,
    Users,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import {
    EmptyState,
    PickupStatusPill,
    Pill,
    Segmented,
    TypeBadge,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import {
    collectedDifference,
    QuantityDifference,
} from '@/components/purchasing/quantity-difference';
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
    SelectSeparator,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatRupees, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { shiftLabel, tripLabel } from '@/lib/trips';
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
import type { Pickup, Rate, Trip } from '@/types/app';

/** 'unsent': still to collect and not on a driver's phone yet. */
type StatusFilter = 'all' | 'unsent' | Pickup['status'];
type View = 'list' | 'driver';

const VIEW_KEY = 'purchase-plan.view';

const STATUS_ORDER: Record<Pickup['status'], number> = {
    pending: 0,
    collected: 1,
    cancelled: 2,
};

/** Vendor · Pickup · Driver · Amount · Actions, on wide screens. */
const COLUMNS =
    'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1.35fr)_minmax(0,1.5fr)_minmax(0,1fr)_12.5rem] lg:items-center lg:gap-6';

function amountOf(item: Pickup): number {
    return item.status === 'collected'
        ? (item.collected_quantity ?? 0) * (item.rate ?? 0)
        : item.estimated_amount;
}

/**
 * The pickups of the plan: a filter bar (status, search, type, driver),
 * then one aligned row per pickup, as a list or grouped by driver.
 */
export function PickupList({
    items,
    trips,
    date,
    planSent,
    suggestions,
    onAdd,
    onAddRate,
    onCollect,
    onEdit,
    onRemove,
    onAssign,
}: {
    items: Pickup[];
    trips: Trip[];
    /** The day of the plan. */
    date: string;
    /** The plan has gone to the drivers at least once. */
    planSent: boolean;
    /** Rates ticked on the rates page that are not in the plan yet. */
    suggestions: Rate[];
    onAdd: () => void;
    onAddRate: (rateId: number) => void;
    onCollect: (item: Pickup) => void;
    onEdit: (item: Pickup) => void;
    onRemove: (item: Pickup) => void;
    /** Give these pickups to one driver. */
    onAssign: (ids: number[]) => void;
}) {
    const [status, setStatus] = useState<StatusFilter>('all');
    const [query, setQuery] = useState('');
    const [type, setType] = useState<PoultryType | 'all'>('all');
    const [driver, setDriver] = useState<string>('all');
    const [view, setViewState] = useState<View>(() =>
        typeof window !== 'undefined' &&
        window.localStorage.getItem(VIEW_KEY) === 'driver'
            ? 'driver'
            : 'list',
    );

    const setView = (next: View) => {
        setViewState(next);
        window.localStorage.setItem(VIEW_KEY, next);
    };

    const needle = query.trim().toLowerCase();
    const matchesSearch = (item: Pickup) =>
        needle === '' ||
        [
            item.vendor.name,
            item.vendor.location,
            item.vendor.phone_display,
            item.vendor.contact_person,
            item.farm?.name,
            item.farm?.address,
            item.trip?.label,
            item.note,
        ].some((text) => text?.toLowerCase().includes(needle));

    const matchesDriver = (item: Pickup) =>
        driver === 'all' ||
        (driver === 'none'
            ? item.trip === null
            : String(item.trip?.id) === driver);

    // Everything except the status filter, so the tabs can show their counts.
    const narrowed = items.filter(
        (i) =>
            matchesSearch(i) &&
            matchesDriver(i) &&
            (type === 'all' || i.poultry_type === type),
    );

    const isUnsent = (i: Pickup) =>
        i.status === 'pending' && i.sent_at === null;
    const matchesStatus = (i: Pickup, s: StatusFilter) =>
        s === 'all' || (s === 'unsent' ? isUnsent(i) : i.status === s);

    const visible = narrowed
        .filter((i) => matchesStatus(i, status))
        .sort(
            (a, b) =>
                STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
                a.vendor.name.localeCompare(b.vendor.name),
        );

    const count = (s: StatusFilter) =>
        narrowed.filter((i) => matchesStatus(i, s)).length;

    const tabs: { value: StatusFilter; label: string }[] = [
        { value: 'all', label: t('All') },
        { value: 'pending', label: t('To collect') },
        // After the first send, new or moved pickups wait here to be sent.
        ...(planSent && (items.some(isUnsent) || status === 'unsent')
            ? [{ value: 'unsent' as const, label: t('Not sent') }]
            : []),
        { value: 'collected', label: t('Collected') },
        ...(items.some((i) => i.status === 'cancelled')
            ? [{ value: 'cancelled' as const, label: t('Cancelled') }]
            : []),
    ];

    const typesInPlan = POULTRY_TYPES.filter((p) =>
        items.some((i) => i.poultry_type === p.value),
    );

    const filtered =
        status !== 'all' || needle !== '' || type !== 'all' || driver !== 'all';

    const clear = () => {
        setStatus('all');
        setQuery('');
        setType('all');
        setDriver('all');
    };

    const rowProps = {
        trips,
        date,
        planSent,
        onAssign: (item: Pickup) => onAssign([item.id]),
        onCollect,
        onEdit,
        onRemove,
    };

    return (
        <Panel className="overflow-hidden">
            {/* Title and status tabs */}
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b px-5 pt-5 sm:px-6">
                <div className="pb-3">
                    <h2 className="text-base font-bold">{t('Pickups')}</h2>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                        {t('Who we buy from, how much, and who collects it.')}
                    </p>
                </div>
                <div
                    role="tablist"
                    aria-label={t('Filter by status')}
                    className="-mb-px flex max-w-full [scrollbar-width:none] gap-1 overflow-x-auto"
                >
                    {tabs.map((tab) => {
                        const selected = status === tab.value;

                        return (
                            <button
                                key={tab.value}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                onClick={() => setStatus(tab.value)}
                                className={cn(
                                    'flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:bg-muted focus-visible:outline-none',
                                    selected
                                        ? 'border-primary text-foreground'
                                        : 'border-transparent text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {tab.label}
                                <span
                                    className={cn(
                                        'min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs tabular-nums',
                                        selected
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    {count(tab.value)}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Suggestions from the rates page */}
            {suggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-b bg-status-good/[0.05] px-5 py-3 sm:px-6">
                    <span className="me-1 flex items-center gap-1.5 text-xs font-bold text-status-good-text">
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        {t('Chosen on the rates page')}
                    </span>
                    {suggestions.map((r) => (
                        <button
                            key={r.id}
                            type="button"
                            onClick={() => onAddRate(r.id)}
                            className="group flex h-9 items-center gap-2 rounded-full border bg-card ps-1 pe-3 text-sm shadow-xs transition-colors hover:border-status-good/60 hover:bg-status-good/[0.06] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            <span className="flex size-7 items-center justify-center rounded-full bg-status-good/15 text-status-good-text transition-colors group-hover:bg-status-good group-hover:text-white">
                                <Plus className="size-4" aria-hidden="true" />
                            </span>
                            <span className="max-w-40 truncate font-semibold">
                                {r.vendor.name}
                            </span>
                            <span
                                className={cn(
                                    'size-1.5 rounded-full',
                                    POULTRY[r.poultry_type].dot,
                                )}
                                aria-hidden="true"
                            />
                            <span className="text-muted-foreground tabular-nums">
                                {formatTradeRate(r.poultry_type, r.rate)}
                                {rateSuffix(r.poultry_type)}
                            </span>
                        </button>
                    ))}
                </div>
            )}

            {/* Toolbar */}
            {items.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 px-5 py-3 sm:px-6">
                    <div className="relative min-w-48 flex-1 sm:max-w-xs">
                        <Search
                            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <Input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t('Search vendor, farm or driver')}
                            aria-label={t('Search pickups')}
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

                    {typesInPlan.length > 1 && (
                        <Segmented
                            label={t('Filter by type')}
                            value={type}
                            onChange={setType}
                            className="max-w-full [scrollbar-width:none] overflow-x-auto"
                            options={[
                                { value: 'all', label: t('All types') },
                                ...typesInPlan.map((p) => ({
                                    value: p.value,
                                    label: p.label,
                                    dot: p.dot,
                                })),
                            ]}
                        />
                    )}

                    {trips.length > 0 && (
                        <Select value={driver} onValueChange={setDriver}>
                            <SelectTrigger
                                className={cn(
                                    'rounded-xl data-[size=default]:h-10',
                                    driver !== 'all' &&
                                        'border-primary/50 bg-primary/[0.04]',
                                )}
                                aria-label={t('Filter by driver')}
                            >
                                <Truck className="size-4" aria-hidden="true" />
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    {t('All drivers')}
                                </SelectItem>
                                <SelectItem value="none">
                                    {t('No driver yet')}
                                </SelectItem>
                                <SelectSeparator />
                                {trips.map((trip) => (
                                    <SelectItem
                                        key={trip.id}
                                        value={String(trip.id)}
                                    >
                                        {trip.driver.name}
                                        {shiftLabel(trip) &&
                                            ` · ${shiftLabel(trip)}`}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}

                    {filtered && (
                        <Button
                            variant="ghost"
                            onClick={clear}
                            className="h-10 rounded-xl px-3 text-sm font-semibold text-muted-foreground"
                        >
                            <X />
                            {t('Clear filters')}
                        </Button>
                    )}

                    <div className="ms-auto">
                        <Segmented
                            label={t('Show as')}
                            value={view}
                            onChange={setView}
                            options={[
                                {
                                    value: 'list',
                                    label: t('List'),
                                    icon: LayoutList,
                                },
                                {
                                    value: 'driver',
                                    label: t('By driver'),
                                    icon: Users,
                                },
                            ]}
                        />
                    </div>
                </div>
            )}

            {/* Rows */}
            {items.length === 0 ? (
                <EmptyState
                    icon={ClipboardList}
                    title={t('Nothing in the plan yet')}
                    description={t(
                        'Add the vendors you will buy from. You can split one quantity between two vendors.',
                    )}
                    action={
                        <Button
                            onClick={onAdd}
                            className="h-11 rounded-xl px-5 font-semibold"
                        >
                            <Plus />
                            {t('Add vendor')}
                        </Button>
                    }
                    className="m-5 border-2 sm:m-6"
                />
            ) : visible.length === 0 ? (
                <EmptyState
                    icon={SearchX}
                    title={t('No pickups match these filters')}
                    action={
                        <Button
                            variant="outline"
                            onClick={clear}
                            className="h-10 rounded-xl"
                        >
                            {t('Clear filters')}
                        </Button>
                    }
                    className="mx-5 mb-5 sm:mx-6 sm:mb-6"
                />
            ) : (
                <>
                    <div
                        className={cn(
                            'hidden border-y bg-muted/40 px-6 py-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase',
                            COLUMNS,
                        )}
                        aria-hidden="true"
                    >
                        <span>{t('Vendor')}</span>
                        <span>{t('Pickup')}</span>
                        <span>{t('Driver')}</span>
                        <span className="text-end">{t('Amount')}</span>
                        <span />
                    </div>

                    {view === 'list' ? (
                        <ul className="divide-y border-t lg:border-t-0">
                            {visible.map((item) => (
                                <PickupRow
                                    key={item.id}
                                    item={item}
                                    {...rowProps}
                                />
                            ))}
                        </ul>
                    ) : (
                        <DriverGroups
                            items={visible}
                            trips={trips}
                            onAssign={onAssign}
                            renderRow={(item) => (
                                <PickupRow
                                    key={item.id}
                                    item={item}
                                    {...rowProps}
                                />
                            )}
                        />
                    )}

                    {filtered && (
                        <p className="border-t px-6 py-2.5 text-xs text-muted-foreground">
                            {t('Showing :shown of :total pickups', {
                                shown: visible.length,
                                total: items.length,
                            })}
                        </p>
                    )}
                </>
            )}
        </Panel>
    );
}

/** The rows grouped under their driver; the ones without a driver first. */
function DriverGroups({
    items,
    trips,
    onAssign,
    renderRow,
}: {
    items: Pickup[];
    trips: Trip[];
    onAssign: (ids: number[]) => void;
    renderRow: (item: Pickup) => ReactNode;
}) {
    // Still to collect and nobody to collect it: these need attention.
    const unassigned = items.filter(
        (i) => i.trip === null && i.status === 'pending',
    );
    // Collected or cancelled without a driver: shown last, quietly.
    const rest = items.filter((i) => i.trip === null && i.status !== 'pending');
    const known = new Map<number, Trip>();

    for (const trip of trips) {
        known.set(trip.id, trip);
    }

    for (const item of items) {
        if (item.trip && !known.has(item.trip.id)) {
            known.set(item.trip.id, item.trip);
        }
    }

    const groups = [...known.values()]
        .map((trip) => ({
            trip,
            items: items.filter((i) => i.trip?.id === trip.id),
        }))
        .filter((g) => g.items.length > 0);

    const pendingIds = unassigned.map((i) => i.id);

    return (
        <div className="border-t lg:border-t-0">
            {unassigned.length > 0 && (
                <section>
                    <GroupHeader
                        icon={UserRound}
                        title={t('No driver yet')}
                        items={unassigned}
                        warn
                        action={
                            pendingIds.length > 0 && (
                                <Button
                                    size="sm"
                                    onClick={() => onAssign(pendingIds)}
                                    className="h-9 rounded-lg font-semibold"
                                >
                                    <UserRound />
                                    {t('Give to driver or trip')}
                                </Button>
                            )
                        }
                    />
                    <ul className="divide-y">{unassigned.map(renderRow)}</ul>
                </section>
            )}
            {groups.map((g) => (
                <section key={g.trip.id}>
                    <GroupHeader
                        icon={Truck}
                        title={g.trip.driver.name}
                        subtitle={[
                            g.trip.vehicle.name,
                            g.trip.vehicle.plate_number,
                            shiftLabel(g.trip),
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                        items={g.items}
                    />
                    <ul className="divide-y">{g.items.map(renderRow)}</ul>
                </section>
            ))}
            {rest.length > 0 && (
                <section>
                    <GroupHeader
                        icon={UserRound}
                        title={t('Without a driver')}
                        items={rest}
                    />
                    <ul className="divide-y">{rest.map(renderRow)}</ul>
                </section>
            )}
        </div>
    );
}

function GroupHeader({
    icon: Icon,
    title,
    subtitle,
    items,
    warn = false,
    action,
}: {
    icon: LucideIcon;
    title: string;
    subtitle?: string;
    items: Pickup[];
    warn?: boolean;
    action?: ReactNode;
}) {
    const total = items.reduce((sum, i) => sum + amountOf(i), 0);

    return (
        <div
            className={cn(
                'flex flex-wrap items-center gap-3 border-b px-5 py-3 sm:px-6',
                warn ? 'bg-status-warning/[0.08]' : 'bg-muted/40',
            )}
        >
            <span
                className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-full',
                    warn
                        ? 'bg-status-warning/25 text-status-warning-text'
                        : 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
                )}
            >
                <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{title}</p>
                <p className="truncate text-xs text-muted-foreground tabular-nums">
                    {[
                        subtitle,
                        items.length === 1
                            ? t('1 pickup')
                            : t(':count pickups', { count: items.length }),
                        formatRupees(Math.round(total)),
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </p>
            </div>
            {action}
        </div>
    );
}

function PickupRow({
    item,
    trips,
    date,
    planSent,
    onAssign,
    onCollect,
    onEdit,
    onRemove,
}: {
    item: Pickup;
    trips: Trip[];
    date: string;
    planSent: boolean;
    /** Opens "Give to driver or trip" for this one. */
    onAssign: (item: Pickup) => void;
    onCollect: (item: Pickup) => void;
    onEdit: (item: Pickup) => void;
    onRemove: (item: Pickup) => void;
}) {
    const isPending = item.status === 'pending';
    const isCollected = item.status === 'collected';
    const farm = farmText(item.farm);
    const difference = collectedDifference(item);
    /** Added or moved after the plan went out: the driver has not got it. */
    const waitingToSend = isPending && planSent && item.sent_at === null;

    const assign = (value: string) =>
        router.post(
            PurchasePlanController.assignItem.form(item.id).action,
            { trip_id: value === 'none' ? null : Number(value) },
            { preserveScroll: true },
        );
    const choose = (value: string) =>
        value === 'other' ? onAssign(item) : assign(value);

    return (
        <li
            className={cn(
                'relative grid gap-3 px-5 py-4 transition-colors hover:bg-muted/30 sm:px-6',
                COLUMNS,
                item.status === 'cancelled' && 'opacity-55',
            )}
        >
            {/* Status accent on the leading edge */}
            <span
                className={cn(
                    'absolute inset-y-3 start-0 w-1 rounded-e-full',
                    isCollected
                        ? 'bg-status-good'
                        : isPending &&
                            (item.rate === null ||
                                item.trip === null ||
                                waitingToSend)
                          ? 'bg-status-warning'
                          : 'bg-transparent',
                )}
                aria-hidden="true"
            />

            {/* Vendor */}
            <div className="flex min-w-0 items-start gap-3">
                <VendorAvatar name={item.vendor.name} />
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold">
                            {item.vendor.name}
                        </span>
                        <VendorKindPill kind={item.vendor.kind} brokerOnly />
                    </p>
                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                        <bdi dir="ltr">{item.vendor.phone_display}</bdi>
                        {item.vendor.location && ` · ${item.vendor.location}`}
                    </p>
                    {farm && (
                        <p className="mt-1 flex min-w-0 items-center gap-1 text-xs font-medium">
                            <MapPin
                                className="size-3.5 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            <span className="truncate">{farm}</span>
                        </p>
                    )}
                    {item.note && (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground italic">
                            “{item.note}”
                        </p>
                    )}
                </div>
            </div>

            {/* Mobile: the rest sits in a two-column block under the vendor */}
            <div className="grid grid-cols-2 gap-3 ps-13 lg:contents">
                {/* Pickup */}
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                        <TypeBadge type={item.poultry_type} iconOnly />
                        <span className="text-sm font-bold tabular-nums">
                            {formatQtyLong(item.poultry_type, item.quantity)}
                        </span>
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {isCollected ? (
                            <>
                                <span className="flex items-center gap-1 text-xs font-semibold text-status-good-text tabular-nums">
                                    <PackageCheck
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    {t('Got :quantity', {
                                        quantity: formatQty(
                                            item.poultry_type,
                                            item.collected_quantity,
                                        ),
                                    })}
                                    {item.collected_at &&
                                        ` · ${formatTime(item.collected_at)}`}
                                </span>
                                {difference !== null && difference !== 0 && (
                                    <QuantityDifference
                                        type={item.poultry_type}
                                        difference={difference}
                                    />
                                )}
                            </>
                        ) : waitingToSend ? (
                            <Pill tone="warning" icon={Send}>
                                {t('Not sent yet')}
                            </Pill>
                        ) : isPending && item.sent_at ? (
                            <Pill tone="info" icon={Smartphone}>
                                {t('With driver')}
                            </Pill>
                        ) : (
                            <PickupStatusPill status={item.status} />
                        )}
                    </div>
                </div>

                {/* Amount (before the driver on phones, so money sits beside quantity) */}
                <div className="min-w-0 text-end lg:order-1">
                    {item.rate === null ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-status-warning-text">
                            <AlertTriangle
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {t('No rate yet')}
                        </span>
                    ) : (
                        <>
                            <p className="text-base leading-tight font-bold tabular-nums">
                                {formatRupees(Math.round(amountOf(item)))}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {formatTradeRate(item.poultry_type, item.rate)}
                                {rateSuffix(item.poultry_type)}
                                {isPending && ` · ${t('expected')}`}
                            </p>
                        </>
                    )}
                </div>

                {/* Driver */}
                <div className="col-span-2 min-w-0 lg:col-span-1">
                    {isPending ? (
                        trips.length > 0 ? (
                            <Select
                                value={item.trip ? String(item.trip.id) : ''}
                                onValueChange={choose}
                            >
                                <SelectTrigger
                                    className={cn(
                                        'w-full min-w-0 rounded-xl data-[size=default]:h-10',
                                        item.trip === null &&
                                            'border-dashed border-status-warning/70 bg-status-warning/[0.06]',
                                    )}
                                    aria-label={t('Driver for :name', {
                                        name: item.vendor.name,
                                    })}
                                >
                                    <span className="flex min-w-0 items-center gap-2">
                                        <Truck
                                            className="size-4 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            <SelectValue
                                                placeholder={t(
                                                    'Choose a driver',
                                                )}
                                            />
                                        </span>
                                    </span>
                                </SelectTrigger>
                                <SelectContent>
                                    {trips.map((trip) => (
                                        <SelectItem
                                            key={trip.id}
                                            value={String(trip.id)}
                                        >
                                            {tripLabel(trip, date)}
                                        </SelectItem>
                                    ))}
                                    <SelectSeparator />
                                    <SelectItem value="other">
                                        {t('Another driver or trip…')}
                                    </SelectItem>
                                    {item.trip && (
                                        <SelectItem value="none">
                                            {t('No driver')}
                                        </SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        ) : (
                            <button
                                type="button"
                                onClick={() => onAssign(item)}
                                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                            >
                                <Truck className="size-4" aria-hidden="true" />
                                {t('Give to driver or trip')}
                            </button>
                        )
                    ) : item.trip ? (
                        <p className="flex min-w-0 items-center gap-2 text-sm">
                            <Truck
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                            />
                            <span className="truncate">
                                {tripLabel(item.trip, date)}
                            </span>
                        </p>
                    ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                    )}
                </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-1.5 lg:order-2">
                {isPending &&
                    (item.rate === null ? (
                        <Button
                            onClick={() => onEdit(item)}
                            className="h-10 flex-1 rounded-xl font-semibold lg:flex-none"
                        >
                            <PencilLine />
                            {t('Enter rate')}
                        </Button>
                    ) : (
                        <Button
                            variant="outline"
                            onClick={() => onCollect(item)}
                            className="h-10 flex-1 rounded-xl border-status-good/40 font-semibold text-status-good-text hover:bg-status-good/10 hover:text-status-good-text lg:flex-none"
                        >
                            <PackageCheck />
                            {t('Mark collected')}
                        </Button>
                    ))}
                {isCollected && (
                    <>
                        <Button
                            variant="ghost"
                            onClick={() => onCollect(item)}
                            className="h-10 rounded-xl font-semibold text-muted-foreground"
                        >
                            <PencilLine />
                            {t('Correct')}
                        </Button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-10 shrink-0 rounded-xl"
                                    aria-label={t('More actions for :name', {
                                        name: item.vendor.name,
                                    })}
                                >
                                    <MoreHorizontal />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                align="end"
                                className="min-w-52"
                            >
                                <DropdownMenuItem
                                    onSelect={() => onCollect(item)}
                                >
                                    <PencilLine />
                                    {t('Correct collected amount')}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onSelect={() =>
                                        router.post(
                                            PurchasePlanController.undoCollect.form(
                                                item.id,
                                            ).action,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                >
                                    <Undo2 />
                                    {t('Undo collection')}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </>
                )}
                {isPending && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="size-10 shrink-0 rounded-xl"
                                aria-label={t('More actions for :name', {
                                    name: item.vendor.name,
                                })}
                            >
                                <MoreHorizontal />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-52">
                            <DropdownMenuItem onSelect={() => onEdit(item)}>
                                <PencilLine />
                                {t('Change quantity or rate')}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                onSelect={() => onRemove(item)}
                                className="text-destructive focus:text-destructive"
                            >
                                <Trash2 />
                                {t('Remove from plan')}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </li>
    );
}
