import { router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, Columns3, Layers, X } from 'lucide-react';
import { Segmented } from '@/components/app';
import { CustomerPicker } from '@/components/orders/customer-picker';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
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
import { t } from '@/lib/i18n';
import { POULTRY, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { index as reportsIndex } from '@/routes/reports';
import { cn } from '@/lib/utils';
import { shortcuts } from './range-filter';
import type {
    ReportColumn,
    ReportCustomerOption,
    ReportFilters,
} from './types';

type TypeChoice = PoultryType | 'all';

const TYPE_OPTIONS: { value: TypeChoice; label: string; icon: LucideIcon }[] = [
    { value: 'all', label: t('All types'), icon: Layers },
    ...POULTRY_TYPES.map((p) => ({
        value: p.value,
        label: p.label,
        icon: POULTRY[p.value].icon,
    })),
];

/** The report's address for a set of filters, so it can be shared or bookmarked. */
export function reportQuery(filters: ReportFilters) {
    return {
        customer: filters.customer ?? undefined,
        from: filters.from,
        to: filters.to,
        type: filters.type ?? undefined,
        show: filters.show === 'all' ? undefined : filters.show,
        method: filters.method ?? undefined,
        bill: filters.bill ?? undefined,
        driver: filters.driver ?? undefined,
        columns: filters.columns.join(','),
    };
}

/** Something besides the customer and the dates is chosen. */
export function isNarrowed(filters: ReportFilters): boolean {
    return (
        filters.type !== null ||
        filters.show !== 'all' ||
        filters.method !== null ||
        filters.bill !== null ||
        filters.driver !== null
    );
}

/** A drop-down where "all" means the filter is off. */
function Choice({
    label,
    value,
    all,
    options,
    onChange,
}: {
    label: string;
    value: string | null;
    all: string;
    options: { value: string; label: string }[];
    onChange: (value: string | null) => void;
}) {
    return (
        <div className="grid min-w-0 grid-cols-1 gap-1 text-xs font-semibold text-muted-foreground">
            {label}
            <Select
                value={value ?? 'all'}
                onValueChange={(v) => onChange(v === 'all' ? null : v)}
            >
                <SelectTrigger
                    aria-label={label}
                    className="w-full rounded-xl text-foreground data-[size=default]:h-11"
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="all">{all}</SelectItem>
                    {options.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                            {o.label}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

/**
 * Which customer, which days, which poultry type, and the finer filters.
 * Every change shows the report straight away.
 */
export function CustomerFilters({
    filters,
    customers,
    today,
    drivers,
    methods,
    columns,
    firstDay,
    onColumns,
}: {
    filters: ReportFilters;
    customers: ReportCustomerOption[];
    today: string;
    drivers: { id: number; name: string }[];
    methods: { value: string; label: string }[];
    columns: ReportColumn[];
    /** The customer's first delivery or payment, for "All time". */
    firstDay: string | null;
    onColumns: (columns: string[]) => void;
}) {
    const apply = (next: Partial<ReportFilters>) => {
        const merged = { ...filters, ...next };

        // The last day may never come before the first.
        if (merged.to < merged.from) {
            merged.to = merged.from;
        }

        router.get(
            reportsIndex.url({ query: reportQuery(merged) }),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const dates = [
        ...shortcuts(today),
        ...(firstDay && firstDay <= today
            ? [{ label: t('All time'), from: firstDay, to: today }]
            : []),
    ];

    return (
        <div className="grid grid-cols-1 gap-4 rounded-2xl border bg-card p-4 sm:p-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] print:hidden">
            <div className="grid min-w-0 grid-cols-1 content-start gap-1.5">
                <p className="text-xs font-semibold text-muted-foreground">
                    {t('1. Customer')}
                </p>
                <CustomerPicker
                    customers={customers}
                    name="customer"
                    defaultId={filters.customer ?? undefined}
                    autoFocus={filters.customer === null}
                    onChange={(c) => apply({ customer: c?.id ?? null })}
                />
            </div>

            <div className="grid min-w-0 grid-cols-1 content-start gap-4">
                <div className="grid gap-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">
                        {t('2. Dates')}
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                        <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold text-muted-foreground">
                            {t('From')}
                            <Input
                                type="date"
                                value={filters.from}
                                max={today}
                                required
                                onChange={(e) =>
                                    e.target.value &&
                                    apply({ from: e.target.value })
                                }
                                className="h-11 rounded-xl text-foreground"
                            />
                        </label>
                        <ArrowRight
                            className="mb-3.5 hidden size-4 shrink-0 text-muted-foreground sm:block rtl:rotate-180"
                            aria-hidden="true"
                        />
                        <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold text-muted-foreground">
                            {t('To')}
                            <Input
                                type="date"
                                value={filters.to}
                                min={filters.from}
                                max={today}
                                required
                                onChange={(e) =>
                                    e.target.value &&
                                    apply({ to: e.target.value })
                                }
                                className="h-11 rounded-xl text-foreground"
                            />
                        </label>
                    </div>
                </div>

                <div className="grid gap-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">
                        {t('3. Type')}
                    </p>
                    <Segmented<TypeChoice>
                        label={t('Which poultry type')}
                        value={filters.type ?? 'all'}
                        onChange={(value) =>
                            apply({ type: value === 'all' ? null : value })
                        }
                        options={TYPE_OPTIONS}
                        className="h-11 w-full overflow-x-auto [&>button]:flex-1 [&>button]:justify-center"
                    />
                </div>
            </div>

            <div
                role="group"
                aria-label={t('Quick dates')}
                className="flex flex-wrap gap-2 lg:col-span-2"
            >
                {dates.map((d) => {
                    const active =
                        d.from === filters.from && d.to === filters.to;

                    return (
                        <button
                            key={d.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => apply({ from: d.from, to: d.to })}
                            className={cn(
                                'h-9 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                active
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                            )}
                        >
                            {d.label}
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2 lg:col-span-2 xl:grid-cols-5">
                <Choice
                    label={t('Show')}
                    value={filters.show === 'all' ? null : filters.show}
                    all={t('Everything')}
                    options={[
                        { value: 'deliveries', label: t('Only deliveries') },
                        { value: 'payments', label: t('Only payments') },
                    ]}
                    // A payment method only goes with payments.
                    onChange={(v) =>
                        apply({
                            show: (v ?? 'all') as ReportFilters['show'],
                            method: v === 'payments' ? filters.method : null,
                        })
                    }
                />
                <Choice
                    label={t('Paid by')}
                    value={filters.method}
                    all={t('Any method')}
                    options={methods.map((m) => ({
                        value: m.value,
                        label: t(m.label),
                    }))}
                    onChange={(method) =>
                        apply({ method, show: method ? 'payments' : 'all' })
                    }
                />
                <Choice
                    label={t('Bill')}
                    value={filters.bill}
                    all={t('All bills')}
                    options={[
                        { value: 'unpaid', label: t('Unpaid') },
                        { value: 'partial', label: t('Partly paid') },
                        { value: 'paid', label: t('Paid') },
                    ]}
                    onChange={(v) =>
                        apply({ bill: v as ReportFilters['bill'] })
                    }
                />
                <Choice
                    label={t('Driver')}
                    value={
                        filters.driver === null ? null : String(filters.driver)
                    }
                    all={t('All drivers')}
                    options={drivers.map((d) => ({
                        value: String(d.id),
                        label: d.name,
                    }))}
                    onChange={(v) => apply({ driver: v ? Number(v) : null })}
                />
                <div className="grid min-w-0 grid-cols-1 gap-1 text-xs font-semibold text-muted-foreground">
                    {t('Columns')}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                className="h-11 justify-start rounded-xl bg-card font-semibold text-foreground"
                            >
                                <Columns3 />
                                {filters.columns.length === columns.length
                                    ? t('All columns')
                                    : t(':count of :total columns', {
                                          count: filters.columns.length,
                                          total: columns.length,
                                      })}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            className="max-h-96 overflow-y-auto"
                        >
                            {columns.map((c) => (
                                <DropdownMenuCheckboxItem
                                    key={c.key}
                                    checked={filters.columns.includes(c.key)}
                                    disabled={c.always}
                                    // Stay open, to tick several at once.
                                    onSelect={(e) => e.preventDefault()}
                                    onCheckedChange={(on) =>
                                        onColumns(
                                            columns
                                                .map((x) => x.key)
                                                .filter((key) =>
                                                    key === c.key
                                                        ? on
                                                        : filters.columns.includes(
                                                              key,
                                                          ),
                                                ),
                                        )
                                    }
                                >
                                    {t(c.label)}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {isNarrowed(filters) && (
                <Button
                    variant="ghost"
                    onClick={() =>
                        apply({
                            type: null,
                            show: 'all',
                            method: null,
                            bill: null,
                            driver: null,
                        })
                    }
                    className="h-9 w-fit rounded-lg font-semibold text-muted-foreground lg:col-span-2"
                >
                    <X />
                    {t('Clear filters')}
                </Button>
            )}
        </div>
    );
}
