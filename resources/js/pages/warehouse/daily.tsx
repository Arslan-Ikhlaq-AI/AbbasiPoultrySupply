import { router } from '@inertiajs/react';
import {
    CalendarPlus,
    ChevronDown,
    FileSpreadsheet,
    History,
    Printer,
    Truck,
    UserRound,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import { EmptyState, Page, Segmented } from '@/components/app';
import { PRINT_CSS } from '@/components/reports/print-css';
import { PrintDate } from '@/components/reports/print-date';
import { lastDays, RangeFilter } from '@/components/reports/range-filter';
import { rangeLabel } from '@/components/reports/types';
import {
    num,
    Section,
    tableClass,
    td,
    th,
    theadClass,
    Tiles,
} from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { MOVEMENT } from '@/components/warehouse/movement-list';
import type {
    DailyStockReport,
    StockDay,
} from '@/components/warehouse/report-types';
import { UpdateStockButtons } from '@/components/warehouse/update-stock';
import { formatDayLong, formatDayShort, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatQty,
    formatQtyLong,
    POULTRY,
    POULTRY_TYPES,
    UNIT_LABEL,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import {
    daily as dailyRoute,
    dailyExport,
    index as warehouseIndex,
} from '@/routes/warehouse';
import type { StockMovement, Trip } from '@/types/app';

type Props = {
    from: string;
    to: string;
    today: string;
    type: PoultryType;
    report: DailyStockReport;
    /** The day whose details are loaded, if any. */
    day: string | null;
    details: StockMovement[];
    trips: Trip[];
    balances: Record<PoultryType, number>;
};

/** How many more days "Show 10 more days" adds. */
const STEP = 10;

/**
 * Day by day: what came into the warehouse and what went out, with the
 * opening and closing stock of every day. Open a day to see each entry.
 */
export default function DailyStock({
    from,
    to,
    today,
    type,
    report,
    day,
    details,
    trips,
    balances,
}: Props) {
    const [open, setOpen] = useState<string | null>(day);
    const url = (query: Record<string, string>) =>
        dailyRoute.url({ query: { from, to, type, ...query } });
    const go = (query: Record<string, string>) =>
        router.get(url(query), {}, { preserveScroll: true });

    const toggle = (date: string) => {
        if (open === date) {
            setOpen(null);

            return;
        }

        setOpen(date);
        router.reload({ data: { day: date }, only: ['day', 'details'] });
    };

    const tot = report.totals;
    const cameIn = tot.bought + tot.returned;

    return (
        <Page
            eyebrow={t('Stock')}
            title={t('Daily stock report')}
            description={t(
                'What came into the warehouse and what went out, day by day. Open a day to see every entry.',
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
                            href={dailyExport.url({ query: { from, to } })}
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
                presets={[
                    {
                        label: t('Last 10 days'),
                        from: lastDays(today, 10),
                        to: today,
                    },
                    {
                        label: t('Last 30 days'),
                        from: lastDays(today, 30),
                        to: today,
                    },
                ]}
                url={(range) => dailyRoute.url({ query: { ...range, type } })}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <Segmented
                    label={t('Poultry type')}
                    value={type}
                    onChange={(next) => go({ type: next })}
                    options={POULTRY_TYPES.map((p) => ({
                        value: p.value,
                        label: p.label,
                        icon: p.icon,
                    }))}
                />
                <p className="text-sm text-muted-foreground">
                    {t('All figures are in :unit.', {
                        unit: UNIT_LABEL[POULTRY[type].tradeUnit],
                    })}
                </p>
            </div>

            {/* Printed pages only */}
            <div className="hidden border-b pb-3 print:block">
                <p className="text-lg font-bold">
                    {t('Abbasi Poultry Supply · :print_title', {
                        print_title: `${t('Daily stock report')} · ${POULTRY[type].label}`,
                    })}
                </p>
                <p className="text-sm">{rangeLabel(from, to)}</p>
                <p className="text-xs text-muted-foreground">
                    {t('Printed :today', { today: formatDayLong(today) })}
                </p>
            </div>

            <Tiles
                items={[
                    {
                        label: t('Came in'),
                        value: formatQtyLong(type, cameIn),
                        hint: t('Bought :bought · Returned :returned', {
                            bought: formatQty(type, tot.bought),
                            returned: formatQty(type, tot.returned),
                        }),
                        tone: 'good',
                    },
                    {
                        label: t('Went out'),
                        value: formatQtyLong(type, tot.sent_out),
                        hint: t('Loaded onto vehicles or delivered'),
                    },
                    {
                        label: t('Lost'),
                        value: formatQtyLong(type, tot.lost),
                        hint:
                            tot.corrected === 0
                                ? t('No count corrections')
                                : t('Count corrections :change', {
                                      change: signed(type, tot.corrected),
                                  }),
                        tone: tot.lost > 0 ? 'critical' : undefined,
                    },
                    {
                        label: t('In warehouse on :date', {
                            date: formatDayShort(to),
                        }),
                        value: formatQtyLong(type, report.closing),
                        hint: t('Was :opening on :date', {
                            opening: formatQty(type, report.opening),
                            date: formatDayShort(from),
                        }),
                        tone: 'brand',
                    },
                ]}
            />

            <Section
                title={t('Day by day')}
                description={t(
                    'Opening + came in − went out − lost ± corrected = closing. Newest day first.',
                )}
            >
                <div className="overflow-x-auto print:overflow-visible">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Day')}</th>
                                <th className={cn(th, num)}>{t('Opening')}</th>
                                <th className={cn(th, num)}>
                                    {t('Bought in')}
                                </th>
                                <th className={cn(th, num)}>{t('Returned')}</th>
                                <th className={cn(th, num)}>{t('Sent out')}</th>
                                <th className={cn(th, num)}>{t('Lost')}</th>
                                <th className={cn(th, num)}>
                                    {t('Corrected')}
                                </th>
                                <th className={cn(th, num)}>{t('Closing')}</th>
                                <th className={cn(th, 'w-10 print:hidden')}>
                                    <span className="sr-only">
                                        {t('Details')}
                                    </span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {report.days.map((row) => (
                                <Fragment key={row.date}>
                                    <DayRow
                                        row={row}
                                        type={type}
                                        today={today}
                                        open={open === row.date}
                                        onToggle={() => toggle(row.date)}
                                    />
                                    {open === row.date && (
                                        <tr className="border-b bg-muted/30 print:hidden">
                                            <td colSpan={9} className="p-0">
                                                <DayDetails
                                                    row={row}
                                                    type={type}
                                                    loading={day !== row.date}
                                                    movements={
                                                        day === row.date
                                                            ? details
                                                            : []
                                                    }
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </Fragment>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="border-t-2 font-bold">
                                <td className={td}>{t('Total')}</td>
                                <td className={cn(td, num)}>
                                    {formatQty(type, report.opening)}
                                </td>
                                <Cell type={type} value={tot.bought} />
                                <Cell type={type} value={tot.returned} />
                                <Cell type={type} value={tot.sent_out} />
                                <Cell type={type} value={tot.lost} lost />
                                <Cell
                                    type={type}
                                    value={tot.corrected}
                                    signed
                                />
                                <td className={cn(td, num)}>
                                    {formatQty(type, report.closing)}
                                </td>
                                <td className="print:hidden" />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </Section>

            <div className="flex justify-center print:hidden">
                <Button
                    variant="outline"
                    onClick={() => go({ from: lastDaysBefore(from, STEP) })}
                    className="h-11 rounded-xl bg-card px-5 font-semibold"
                >
                    <CalendarPlus />
                    {t('Show :count more days', { count: STEP })}
                </Button>
            </div>
        </Page>
    );
}

/** `days` days before `date`, as YYYY-MM-DD. */
function lastDaysBefore(date: string, days: number): string {
    const [y, m, d] = date.split('-').map(Number);
    const earlier = new Date(y, m - 1, d - days);

    return `${earlier.getFullYear()}-${String(earlier.getMonth() + 1).padStart(2, '0')}-${String(earlier.getDate()).padStart(2, '0')}`;
}

/** "+20 kg" / "−20 kg". */
function signed(type: PoultryType, value: number): string {
    return `${value > 0 ? '+' : '−'}${formatQty(type, Math.abs(value))}`;
}

/** One figure of the table: a quiet dash when nothing happened. */
function Cell({
    type,
    value,
    lost = false,
    signed: withSign = false,
}: {
    type: PoultryType;
    value: number;
    lost?: boolean;
    signed?: boolean;
}) {
    if (value === 0) {
        return <td className={cn(td, num, 'text-muted-foreground')}>—</td>;
    }

    return (
        <td
            className={cn(
                td,
                num,
                lost && 'font-semibold text-status-critical-text',
                withSign &&
                    (value > 0
                        ? 'text-status-good-text'
                        : 'text-status-critical-text'),
            )}
        >
            {withSign ? signed(type, value) : formatQty(type, value)}
        </td>
    );
}

function DayRow({
    row,
    type,
    today,
    open,
    onToggle,
}: {
    row: StockDay;
    type: PoultryType;
    today: string;
    open: boolean;
    onToggle: () => void;
}) {
    const quiet = row.entries === 0;

    return (
        <tr
            className={cn(
                'border-b print:break-inside-avoid',
                open && 'bg-muted/40',
                quiet && 'text-muted-foreground',
            )}
        >
            <td className={td}>
                <button
                    type="button"
                    onClick={onToggle}
                    aria-expanded={open}
                    className="text-start font-bold whitespace-nowrap text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
                >
                    {row.date === today ? t('Today') : formatDayShort(row.date)}
                </button>
                <span className="block text-xs font-normal text-muted-foreground">
                    {quiet
                        ? t('No movement')
                        : row.entries === 1
                          ? t('1 entry')
                          : t(':count entries', { count: row.entries })}
                </span>
            </td>
            <td className={cn(td, num)}>{formatQty(type, row.opening)}</td>
            <Cell type={type} value={row.bought} />
            <Cell type={type} value={row.returned} />
            <Cell type={type} value={row.sent_out} />
            <Cell type={type} value={row.lost} lost />
            <Cell type={type} value={row.corrected} signed />
            <td
                className={cn(
                    td,
                    num,
                    'font-bold',
                    row.closing < 0 && 'text-status-critical-text',
                    quiet && 'font-semibold',
                )}
            >
                {formatQty(type, row.closing)}
            </td>
            <td className={cn(td, 'print:hidden')}>
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={onToggle}
                    aria-expanded={open}
                    aria-label={open ? t('Hide details') : t('Show details')}
                    className="size-8 rounded-lg"
                >
                    <ChevronDown
                        className={cn(
                            'transition-transform',
                            open && 'rotate-180',
                        )}
                    />
                </Button>
            </td>
        </tr>
    );
}

/** Everything behind one day's figures, plus what happened on the vehicles. */
function DayDetails({
    row,
    type,
    loading,
    movements,
}: {
    row: StockDay;
    type: PoultryType;
    loading: boolean;
    movements: StockMovement[];
}) {
    const withDrivers = [
        { label: t('Collected from vendors'), value: row.drivers_collected },
        { label: t('Delivered to customers'), value: row.delivered },
        { label: t('Lost on vehicles'), value: row.lost_on_vehicles },
    ];

    return (
        <div className="grid gap-4 px-4 py-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm">
                <span className="flex items-center gap-2 font-bold">
                    <Truck
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                    />
                    {t('With the drivers this day')}
                </span>
                {withDrivers.map((item) => (
                    <span key={item.label} className="text-muted-foreground">
                        {item.label}:{' '}
                        <span className="font-bold text-foreground tabular-nums">
                            {formatQty(type, item.value)}
                        </span>
                    </span>
                ))}
            </div>

            {loading ? (
                <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                    <Spinner />
                    {t('Loading…')}
                </p>
            ) : movements.length === 0 ? (
                <EmptyState
                    icon={History}
                    title={t('Nothing happened on this day')}
                    description={t(
                        'No stock came in or went out. The closing stock is the same as the opening.',
                    )}
                />
            ) : (
                <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {movements.map((m) => (
                        <MovementLine key={m.id} movement={m} />
                    ))}
                </ul>
            )}
        </div>
    );
}

function MovementLine({ movement }: { movement: StockMovement }) {
    const info = MOVEMENT[movement.type];
    const Icon = info.icon;
    const type = movement.poultry_type;
    const w = movement.warehouse_change;

    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3">
            <span
                className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    info.chip,
                )}
            >
                <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-bold">
                    {t(movement.type_label)}
                    <span className="ms-2 text-xs font-medium text-muted-foreground">
                        {movement.created_at && formatTime(movement.created_at)}
                    </span>
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {movement.trip && (
                        <span className="flex items-center gap-1">
                            <Truck className="size-3.5" aria-hidden="true" />
                            {movement.trip.label}
                        </span>
                    )}
                    {movement.reason && (
                        <span className="italic">{t(movement.reason)}</span>
                    )}
                    {movement.created_by && (
                        <span className="flex items-center gap-1">
                            <UserRound
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {movement.created_by.name}
                        </span>
                    )}
                </p>
            </div>
            <div className="text-end">
                <p className="text-sm font-bold tabular-nums">
                    {formatQty(type, movement.quantity)}
                </p>
                <p
                    className={cn(
                        'text-xs font-semibold tabular-nums',
                        w > 0
                            ? 'text-status-good-text'
                            : w < 0
                              ? 'text-status-critical-text'
                              : 'text-muted-foreground',
                    )}
                >
                    {w === 0
                        ? t('Warehouse: no change')
                        : w > 0
                          ? t('Warehouse +:quantity', {
                                quantity: formatQty(type, w),
                            })
                          : t('Warehouse −:quantity', {
                                quantity: formatQty(type, -w),
                            })}
                </p>
            </div>
        </li>
    );
}

DailyStock.layout = {
    breadcrumbs: [
        { title: t('Warehouse'), href: warehouseIndex() },
        { title: t('Daily stock report'), href: dailyRoute() },
    ],
};
