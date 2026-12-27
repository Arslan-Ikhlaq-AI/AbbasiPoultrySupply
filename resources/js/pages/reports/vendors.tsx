import { Link, router } from '@inertiajs/react';
import {
    Download,
    FileSpreadsheet,
    HandCoins,
    RotateCcw,
    ShoppingCart,
    Store,
    Truck,
    Wallet,
} from 'lucide-react';
import { EmptyState, Page } from '@/components/app';
import { StatCard } from '@/components/dashboard/stat-card';
import { RangeFilter } from '@/components/reports/range-filter';
import { rangeLabel } from '@/components/reports/types';
import { VendorHistoryTable } from '@/components/reports/vendor-history';
import type { VendorReportData } from '@/components/reports/vendor-history';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatNumber, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { POULTRY_TYPES } from '@/lib/poultry';
import {
    vendors as vendorsRoute,
    vendorsExport,
    vendorsPdf,
} from '@/routes/reports';
import type { Option } from '@/types/app';

type Filters = {
    from: string;
    to: string;
    vendor: number | null;
    vendor_kind: string | null;
    type: string | null;
    purchase_kind: string | null;
    show: string;
    method: string | null;
    balance: string;
};

type Props = {
    filters: Filters;
    today: string;
    firstDay: string;
    vendorOptions: Option[];
    methods: Option[];
    report: VendorReportData;
};

/** Only the filters that are set, so the address stays short. */
function toQuery(filters: Filters): Record<string, string> {
    return Object.fromEntries(
        Object.entries(filters)
            .filter(([, value]) => value !== null && value !== 'all')
            .map(([key, value]) => [key, String(value)]),
    );
}

/** Vendor report: every pickup, payment and balance, vendor by vendor. */
export default function VendorReport({
    filters,
    today,
    firstDay,
    vendorOptions,
    methods,
    report,
}: Props) {
    const { totals } = report;
    const query = toQuery(filters);
    const { from, to } = filters;
    const isFiltered = Object.keys(query).length > 2;
    // Some lines are hidden, so they do not add up to the balance.
    const hidesLines =
        filters.type !== null ||
        filters.purchase_kind !== null ||
        filters.method !== null ||
        filters.show !== 'all';

    const selects: {
        key: keyof Filters;
        label: string;
        all: string;
        options: Option[];
    }[] = [
        {
            key: 'vendor',
            label: t('Vendor'),
            all: t('All vendors'),
            options: vendorOptions,
        },
        {
            key: 'vendor_kind',
            label: t('Vendor or broker'),
            all: t('Both'),
            options: [
                { value: 'vendor', label: t('Vendors only') },
                { value: 'broker', label: t('Brokers only') },
            ],
        },
        {
            key: 'type',
            label: t('Type'),
            all: t('All types'),
            options: POULTRY_TYPES.map((p) => ({
                value: p.value,
                label: p.label,
            })),
        },
        {
            key: 'purchase_kind',
            label: t('Kind of purchase'),
            all: t('All purchases'),
            options: [
                { value: 'daily', label: t('Daily pickups') },
                { value: 'stocking', label: t('Bulk purchases') },
            ],
        },
        {
            key: 'show',
            label: t('Show'),
            all: t('Pickups and payments'),
            options: [
                { value: 'pickups', label: t('Only pickups') },
                { value: 'payments', label: t('Only payments') },
            ],
        },
        {
            key: 'method',
            label: t('Paid by'),
            all: t('Any method'),
            options: methods.map((m) => ({ ...m, label: t(m.label) })),
        },
        {
            key: 'balance',
            label: t('Balance'),
            all: t('Any balance'),
            options: [
                { value: 'owed', label: t('We owe them') },
                { value: 'clear', label: t('Nothing owed') },
                { value: 'advance', label: t('Paid in advance') },
            ],
        },
    ];

    return (
        <Page
            eyebrow={t('Reports')}
            title={t('Vendor report')}
            description={t(
                'Every pickup and payment of each vendor, and what we owed after it.',
            )}
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button asChild className="h-11 rounded-xl font-semibold">
                        <a href={vendorsPdf.url({ query })} download>
                            <Download />
                            {t('Download PDF')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <a href={vendorsExport.url({ query })} download>
                            <FileSpreadsheet />
                            {t('Download Excel (CSV)')}
                        </a>
                    </Button>
                </div>
            }
        >
            <RangeFilter
                from={from}
                to={to}
                today={today}
                url={(range) =>
                    vendorsRoute.url({ query: { ...query, ...range } })
                }
                presets={[{ label: t('All days'), from: firstDay, to: today }]}
            />

            <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
                {selects.map((s) => (
                    <div key={s.key} className="grid min-w-0 gap-1">
                        <p className="text-xs font-semibold text-muted-foreground">
                            {s.label}
                        </p>
                        <Select
                            value={String(filters[s.key] ?? 'all')}
                            onValueChange={(value) =>
                                router.get(
                                    vendorsRoute.url({
                                        query: toQuery({
                                            ...filters,
                                            [s.key]: value,
                                        }),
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
                                className="h-11 w-full rounded-xl"
                                aria-label={s.label}
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">{s.all}</SelectItem>
                                {s.options.map((o) => (
                                    <SelectItem key={o.value} value={o.value}>
                                        {o.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                ))}
                {isFiltered && (
                    <Button
                        variant="ghost"
                        asChild
                        className="h-11 self-end rounded-xl font-semibold"
                    >
                        <Link
                            href={vendorsRoute.url({ query: { from, to } })}
                            preserveScroll
                        >
                            <RotateCcw />
                            {t('Clear filters')}
                        </Link>
                    </Button>
                )}
            </div>

            {report.vendors.length === 0 ? (
                <EmptyState
                    icon={Store}
                    title={t('Nothing found for these filters.')}
                    description={t('Try other dates or clear the filters.')}
                />
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard
                            label={t('Pickups')}
                            icon={Truck}
                            value={formatNumber(totals.pickups)}
                        />
                        <StatCard
                            label={t('Total purchase')}
                            icon={ShoppingCart}
                            value={formatRupees(totals.amount)}
                        />
                        <StatCard
                            label={t('Total paid')}
                            icon={HandCoins}
                            value={formatRupees(totals.paid)}
                        />
                        <StatCard
                            featured
                            label={t('We owe vendors')}
                            icon={Wallet}
                            value={formatRupees(totals.owed)}
                        />
                    </div>

                    <article className="mx-auto w-full max-w-5xl rounded-2xl border bg-card p-4 text-[#14245c] tabular-nums shadow-card sm:p-10 dark:text-blue-100">
                        <h2 className="mx-auto w-fit border-b-2 border-[#14245c] px-3 pb-2 text-center text-2xl font-bold sm:text-3xl dark:border-blue-200/50">
                            {filters.vendor
                                ? t('Vendor report')
                                : t('All vendors')}
                        </h2>
                        <p className="mt-2 text-center">
                            {t('History of every pickup')}
                            <span className="block text-sm opacity-70">
                                {rangeLabel(from, to)}
                            </span>
                        </p>
                        {hidesLines && (
                            <p className="mt-3 text-center text-sm opacity-70">
                                {t(
                                    'Some lines are hidden by the filters. The balance still counts everything.',
                                )}
                            </p>
                        )}
                        <div className="mt-7 grid grid-cols-1 gap-10">
                            {report.vendors.map((v) => (
                                <VendorHistoryTable key={v.id} vendor={v} />
                            ))}
                        </div>
                    </article>
                </>
            )}
        </Page>
    );
}

VendorReport.layout = {
    breadcrumbs: [{ title: t('Vendor report'), href: vendorsRoute() }],
};
