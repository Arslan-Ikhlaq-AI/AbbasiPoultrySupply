import { router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, Layers } from 'lucide-react';
import { Segmented } from '@/components/app';
import { CustomerPicker } from '@/components/orders/customer-picker';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import { POULTRY, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { index as reportsIndex } from '@/routes/reports';
import type { ReportCustomerOption, ReportFilters } from './types';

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
    };
}

/**
 * The three filters: which customer, which days, which poultry type.
 * Every change shows the report straight away.
 */
export function CustomerFilters({
    filters,
    customers,
    today,
}: {
    filters: ReportFilters;
    customers: ReportCustomerOption[];
    today: string;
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

    return (
        <div className="grid gap-4 rounded-2xl border bg-card p-4 sm:p-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] print:hidden">
            <div className="grid content-start gap-1.5">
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

            <div className="grid content-start gap-4">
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
        </div>
    );
}
