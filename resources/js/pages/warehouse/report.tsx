import { Link } from '@inertiajs/react';
import {
    CalendarDays,
    FileSpreadsheet,
    Printer,
    Truck,
    UserRound,
    Warehouse as WarehouseIcon,
} from 'lucide-react';
import { Page, TypeBadge } from '@/components/app';
import { PRINT_CSS } from '@/components/reports/print-css';
import { PrintDate } from '@/components/reports/print-date';
import { RangeFilter } from '@/components/reports/range-filter';
import { rangeLabel } from '@/components/reports/types';
import {
    Empty,
    num,
    Section,
    tableClass,
    td,
    th,
    theadClass,
    Tiles,
} from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import type {
    OverallStockReport,
    StockTypeSummary,
} from '@/components/warehouse/report-types';
import { UpdateStockButtons } from '@/components/warehouse/update-stock';
import {
    formatDayLong,
    formatDayShort,
    formatRupees,
} from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatQty,
    formatQtyLong,
    POULTRY,
    POULTRY_TYPES,
    rateText,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import {
    daily as dailyRoute,
    index as warehouseIndex,
    report as reportRoute,
    reportExport,
} from '@/routes/warehouse';
import type { StockMovement, Trip } from '@/types/app';

type Props = {
    from: string;
    to: string;
    today: string;
    report: OverallStockReport;
    trips: Trip[];
    balances: Record<PoultryType, number>;
};

const wrap = 'overflow-x-auto print:overflow-visible';
const bodyRow = 'border-b last:border-b-0 print:break-inside-avoid';

/**
 * The whole warehouse between two dates: how stock came in and went out per
 * type, what was lost and why, every correction, and where it stands now.
 */
export default function StockReport({
    from,
    to,
    today,
    report,
    trips,
    balances,
}: Props) {
    const bulkAmount = report.types.reduce((s, r) => s + r.bulk.amount, 0);
    const bulkCount = report.types.reduce((s, r) => s + r.bulk.purchases, 0);

    return (
        <Page
            eyebrow={t('Stock')}
            title={t('Overall stock report')}
            description={t(
                'The whole warehouse between two dates: what came in, what went out, what was lost and why, and every correction.',
            )}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <UpdateStockButtons trips={trips} balances={balances} />
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <a
                            href={reportExport.url({ query: { from, to } })}
                            download
                        >
                            <FileSpreadsheet />
                            {t('Excel (CSV)')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Printer />
                        {t('Print')}
                    </Button>
                </div>
            }
        >
            <style>{PRINT_CSS}</style>
            <PrintDate from={from} to={to} />

            <RangeFilter
                from={from}
                to={to}
                today={today}
                url={(range) => reportRoute.url({ query: range })}
            />

            <div className="hidden border-b pb-3 print:block">
                <p className="text-lg font-bold">
                    {t('Abbasi Poultry Supply · :print_title', {
                        print_title: t('Overall stock report'),
                    })}
                </p>
                <p className="text-sm">
                    {rangeLabel(from, to)} ·{' '}
                    {report.days === 1
                        ? t('1 day')
                        : t(':days days', { days: report.days })}
                </p>
                <p className="text-xs text-muted-foreground">
                    {t('Printed :today', { today: formatDayLong(today) })}
                </p>
            </div>

            <Tiles
                items={[
                    {
                        label: t('Warehouse stock value now'),
                        value: formatRupees(report.value_now),
                        hint: t('At the latest buying price'),
                        tone: 'brand',
                    },
                    {
                        label: t('Bulk purchases'),
                        value: formatRupees(bulkAmount),
                        hint:
                            bulkCount === 1
                                ? t('1 purchase')
                                : t(':count purchases', { count: bulkCount }),
                    },
                    {
                        label: t('Lost (estimated value)'),
                        value: formatRupees(report.loss_value),
                        hint:
                            report.losses_count === 1
                                ? t('1 loss recorded')
                                : t(':count losses recorded', {
                                      count: report.losses_count,
                                  }),
                        tone: report.loss_value > 0 ? 'critical' : undefined,
                    },
                    {
                        label: t('Count corrections'),
                        value: String(report.corrections_count),
                        hint: t('Times the total was changed by hand'),
                    },
                ]}
            />

            <NowCards types={report.types} />

            <FlowTable report={report} />

            <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                <DriversTable types={report.types} />
                <LossesByType types={report.types} />
            </div>

            <ReasonsTable report={report} />

            <MovementsTable
                title={t('Every loss')}
                description={
                    report.losses_count > report.losses.length
                        ? t('The latest :shown of :count.', {
                              shown: report.losses.length,
                              count: report.losses_count,
                          })
                        : t('Newest first.')
                }
                empty={t('No losses in these days.')}
                rows={report.losses}
                kind="loss"
            />

            <MovementsTable
                title={t('Stock total changed by hand')}
                description={t(
                    'Each time someone counted the warehouse and corrected the number: who, when and why.',
                )}
                empty={t('Nobody corrected the stock in these days.')}
                rows={report.corrections}
                kind="correction"
            />

            <VendorsTable report={report} />
        </Page>
    );
}

/* ------------------------------------------------------------------ */

function NowCards({ types }: { types: StockTypeSummary[] }) {
    return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 print:grid-cols-3">
            {types.map((row) => {
                const info = POULTRY[row.poultry_type];
                const Icon = info.icon;

                return (
                    <section
                        key={row.poultry_type}
                        className="rounded-2xl border bg-card p-5 shadow-card print:break-inside-avoid print:shadow-none"
                    >
                        <div className="flex items-center gap-3">
                            <span
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                    info.chip,
                                )}
                            >
                                <Icon className="size-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                                <h2 className="font-bold">{info.label}</h2>
                                <p className="text-xs text-muted-foreground">
                                    {t('Now')}
                                </p>
                            </div>
                            <Button
                                variant="ghost"
                                asChild
                                className="ms-auto h-9 rounded-lg px-2.5 text-xs font-semibold print:hidden"
                            >
                                <Link
                                    href={dailyRoute.url({
                                        query: { type: row.poultry_type },
                                    })}
                                >
                                    <CalendarDays />
                                    {t('Day by day')}
                                </Link>
                            </Button>
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                    <WarehouseIcon
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    {t('In warehouse')}
                                </dt>
                                <dd
                                    className={cn(
                                        'mt-0.5 text-lg font-bold tabular-nums',
                                        row.now.warehouse < 0 &&
                                            'text-status-critical-text',
                                    )}
                                >
                                    {formatQty(
                                        row.poultry_type,
                                        row.now.warehouse,
                                    )}
                                </dd>
                            </div>
                            <div>
                                <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                    <Truck
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    {t('Out with drivers')}
                                </dt>
                                <dd className="mt-0.5 text-lg font-bold tabular-nums">
                                    {formatQty(
                                        row.poultry_type,
                                        row.now.vehicle,
                                    )}
                                </dd>
                            </div>
                            <div className="col-span-2 flex items-baseline justify-between border-t pt-2">
                                <dt className="text-xs font-semibold text-muted-foreground">
                                    {row.now.unit_cost === null
                                        ? t('Value (no buying price yet)')
                                        : t('Value at :rate', {
                                              rate: rateText(
                                                  row.poultry_type,
                                                  row.now.unit_cost,
                                              ),
                                          })}
                                </dt>
                                <dd className="font-bold tabular-nums">
                                    {formatRupees(row.now.value)}
                                </dd>
                            </div>
                        </dl>
                    </section>
                );
            })}
        </div>
    );
}

function Qty({
    type,
    value,
    tone,
}: {
    type: PoultryType;
    value: number;
    tone?: 'lost' | 'signed';
}) {
    if (value === 0) {
        return <td className={cn(td, num, 'text-muted-foreground')}>—</td>;
    }

    return (
        <td
            className={cn(
                td,
                num,
                tone === 'lost' && 'font-semibold text-status-critical-text',
                tone === 'signed' &&
                    (value > 0
                        ? 'text-status-good-text'
                        : 'text-status-critical-text'),
            )}
        >
            {tone === 'signed' && (value > 0 ? '+' : '−')}
            {formatQty(type, tone === 'signed' ? Math.abs(value) : value)}
        </td>
    );
}

function FlowTable({ report }: { report: OverallStockReport }) {
    return (
        <Section
            title={t('Warehouse stock flow')}
            description={t(
                'Opening + bought in + returned − sent out − lost ± corrected = closing.',
            )}
        >
            <div className={wrap}>
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t('Type')}</th>
                            <th className={cn(th, num)}>
                                {t('Opening :date', {
                                    date: formatDayShort(report.from),
                                })}
                            </th>
                            <th className={cn(th, num)}>{t('Bought in')}</th>
                            <th className={cn(th, num)}>{t('Returned')}</th>
                            <th className={cn(th, num)}>{t('Sent out')}</th>
                            <th className={cn(th, num)}>{t('Lost')}</th>
                            <th className={cn(th, num)}>{t('Corrected')}</th>
                            <th className={cn(th, num)}>
                                {t('Closing :date', {
                                    date: formatDayShort(report.to),
                                })}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {report.types.map((r) => (
                            <tr key={r.poultry_type} className={bodyRow}>
                                <td className={td}>
                                    <TypeBadge type={r.poultry_type} />
                                </td>
                                <td className={cn(td, num)}>
                                    {formatQty(r.poultry_type, r.opening)}
                                </td>
                                <Qty type={r.poultry_type} value={r.bought} />
                                <Qty type={r.poultry_type} value={r.returned} />
                                <Qty type={r.poultry_type} value={r.sent_out} />
                                <Qty
                                    type={r.poultry_type}
                                    value={r.lost}
                                    tone="lost"
                                />
                                <Qty
                                    type={r.poultry_type}
                                    value={r.corrected}
                                    tone="signed"
                                />
                                <td
                                    className={cn(
                                        td,
                                        num,
                                        'font-bold',
                                        r.closing < 0 &&
                                            'text-status-critical-text',
                                    )}
                                >
                                    {formatQtyLong(r.poultry_type, r.closing)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Section>
    );
}

function DriversTable({ types }: { types: StockTypeSummary[] }) {
    return (
        <Section
            title={t('With the drivers')}
            description={t(
                'Stock that went from vendors to customers on the vehicles, without entering the warehouse.',
            )}
        >
            <div className={wrap}>
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t('Type')}</th>
                            <th className={cn(th, num)}>
                                {t('Collected from vendors')}
                            </th>
                            <th className={cn(th, num)}>
                                {t('Delivered to customers')}
                            </th>
                            <th className={cn(th, num)}>
                                {t('Lost on vehicles')}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {types.map((r) => (
                            <tr key={r.poultry_type} className={bodyRow}>
                                <td className={td}>
                                    <TypeBadge type={r.poultry_type} />
                                </td>
                                <Qty
                                    type={r.poultry_type}
                                    value={r.drivers_collected}
                                />
                                <Qty
                                    type={r.poultry_type}
                                    value={r.delivered}
                                />
                                <Qty
                                    type={r.poultry_type}
                                    value={r.lost_on_vehicles}
                                    tone="lost"
                                />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Section>
    );
}

function LossesByType({ types }: { types: StockTypeSummary[] }) {
    return (
        <Section
            title={t('Losses by type')}
            description={t(
                'Warehouse and vehicles together. Loss rate = lost ÷ what came in.',
            )}
        >
            <div className={wrap}>
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t('Type')}</th>
                            <th className={cn(th, num)}>{t('Lost')}</th>
                            <th className={cn(th, num)}>{t('Loss rate')}</th>
                            <th className={cn(th, num)}>
                                {t('Estimated value')}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {types.map((r) => (
                            <tr key={r.poultry_type} className={bodyRow}>
                                <td className={td}>
                                    <TypeBadge type={r.poultry_type} />
                                </td>
                                <Qty
                                    type={r.poultry_type}
                                    value={r.lost_total}
                                    tone="lost"
                                />
                                <td
                                    className={cn(
                                        td,
                                        num,
                                        r.loss_rate !== null &&
                                            r.loss_rate >= 2 &&
                                            'font-bold text-status-critical-text',
                                    )}
                                >
                                    {r.loss_rate === null
                                        ? '—'
                                        : `${r.loss_rate}%`}
                                </td>
                                <td className={cn(td, num)}>
                                    {r.loss_value === 0
                                        ? '—'
                                        : formatRupees(r.loss_value)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Section>
    );
}

function ReasonsTable({ report }: { report: OverallStockReport }) {
    return (
        <Section
            title={t('Why stock was lost')}
            description={t('Each loss by the reason it was saved with.')}
        >
            {report.reasons.length === 0 ? (
                <Empty>{t('No losses in these days.')}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Reason')}</th>
                                <th className={cn(th, num)}>{t('Entries')}</th>
                                {POULTRY_TYPES.map((p) => (
                                    <th key={p.value} className={cn(th, num)}>
                                        {p.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {report.reasons.map((r) => (
                                <tr key={r.reason} className={bodyRow}>
                                    <td className={cn(td, 'font-semibold')}>
                                        {t(r.reason)}
                                    </td>
                                    <td className={cn(td, num)}>{r.entries}</td>
                                    {POULTRY_TYPES.map((p) => (
                                        <Qty
                                            key={p.value}
                                            type={p.value}
                                            value={r.types[p.value]}
                                            tone="lost"
                                        />
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}

function MovementsTable({
    title,
    description,
    empty,
    rows,
    kind,
}: {
    title: string;
    description: string;
    empty: string;
    rows: StockMovement[];
    kind: 'loss' | 'correction';
}) {
    return (
        <Section title={title} description={description}>
            {rows.length === 0 ? (
                <Empty>{empty}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Day')}</th>
                                <th className={th}>{t('Type')}</th>
                                <th className={cn(th, num)}>
                                    {kind === 'loss'
                                        ? t('Lost')
                                        : t('Stock change')}
                                </th>
                                {kind === 'loss' && (
                                    <th className={th}>{t('Where')}</th>
                                )}
                                <th className={th}>{t('Reason')}</th>
                                <th className={th}>{t('By')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((m) => (
                                <tr key={m.id} className={bodyRow}>
                                    <td className={cn(td, 'whitespace-nowrap')}>
                                        {formatDayShort(m.date.slice(0, 10))}
                                    </td>
                                    <td className={td}>
                                        <TypeBadge type={m.poultry_type} />
                                    </td>
                                    <Qty
                                        type={m.poultry_type}
                                        value={
                                            kind === 'loss'
                                                ? m.quantity
                                                : m.warehouse_change
                                        }
                                        tone={
                                            kind === 'loss' ? 'lost' : 'signed'
                                        }
                                    />
                                    {kind === 'loss' && (
                                        <td className={td}>
                                            {m.trip ? (
                                                <span className="flex items-center gap-1.5">
                                                    <Truck
                                                        className="size-3.5 shrink-0 text-muted-foreground"
                                                        aria-hidden="true"
                                                    />
                                                    {m.trip.label}
                                                </span>
                                            ) : (
                                                t('Warehouse')
                                            )}
                                        </td>
                                    )}
                                    <td
                                        className={cn(
                                            td,
                                            'text-muted-foreground',
                                        )}
                                    >
                                        {m.reason ? t(m.reason) : '—'}
                                    </td>
                                    <td className={td}>
                                        {m.created_by ? (
                                            <span className="flex items-center gap-1.5 whitespace-nowrap">
                                                <UserRound
                                                    className="size-3.5 text-muted-foreground"
                                                    aria-hidden="true"
                                                />
                                                {m.created_by.name}
                                            </span>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}

function VendorsTable({ report }: { report: OverallStockReport }) {
    return (
        <Section
            title={t('Bulk purchases by vendor')}
            description={t(
                'Bought straight into the warehouse in these days, biggest first.',
            )}
        >
            {report.vendors.length === 0 ? (
                <Empty>{t('No bulk purchases in these days.')}</Empty>
            ) : (
                <div className={wrap}>
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Vendor')}</th>
                                <th className={cn(th, num)}>
                                    {t('Purchases')}
                                </th>
                                <th className={th}>{t('Bought')}</th>
                                <th className={cn(th, num)}>{t('Amount')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {report.vendors.map((v) => (
                                <tr key={v.name} className={bodyRow}>
                                    <td className={cn(td, 'font-semibold')}>
                                        {v.name}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {v.purchases}
                                    </td>
                                    <td className={td}>
                                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                                            {v.types.map((ty) => (
                                                <span
                                                    key={ty.poultry_type}
                                                    className="flex items-center gap-1.5 whitespace-nowrap"
                                                >
                                                    <TypeBadge
                                                        type={ty.poultry_type}
                                                    />
                                                    <span className="tabular-nums">
                                                        {formatQty(
                                                            ty.poultry_type,
                                                            ty.bought,
                                                        )}
                                                    </span>
                                                    {ty.short > 0 && (
                                                        <span className="text-xs font-semibold text-status-critical-text">
                                                            {t(
                                                                ':quantity short',
                                                                {
                                                                    quantity:
                                                                        formatQty(
                                                                            ty.poultry_type,
                                                                            ty.short,
                                                                        ),
                                                                },
                                                            )}
                                                        </span>
                                                    )}
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        {formatRupees(v.amount)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}

StockReport.layout = {
    breadcrumbs: [
        { title: t('Warehouse'), href: warehouseIndex() },
        { title: t('Overall stock report'), href: reportRoute() },
    ],
};
