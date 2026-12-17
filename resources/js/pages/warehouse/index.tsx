import { Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    BarChart3,
    CalendarDays,
    ArrowDownToLine,
    ArrowRightLeft,
    CheckCircle2,
    ClipboardCheck,
    PackageMinus,
    PackagePlus,
    Truck,
    Undo2,
    Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useState } from 'react';
import WarehouseController from '@/actions/App/Http/Controllers/WarehouseController';
import { Page, PostButton, TypeBadge } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import { MovementList } from '@/components/warehouse/movement-list';
import {
    CountDialog,
    LossDialog,
    ReturnDialog,
    SettleLossDialog,
} from '@/components/warehouse/stock-dialogs';
import type { UnsettledStock } from '@/components/warehouse/stock-dialogs';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatBaseQty,
    formatQty,
    formatQtyLong,
    formatTradeRate,
    POULTRY,
    rateSuffix,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { tripLabel } from '@/lib/trips';
import { cn } from '@/lib/utils';
import {
    daily as warehouseDaily,
    index as warehouseIndex,
    report as warehouseReport,
} from '@/routes/warehouse';
import type { StockMovement, Trip } from '@/types/app';

type StockRow = {
    poultry_type: PoultryType;
    /** In the warehouse now (kg / pieces). Can go below zero when counts are wrong. */
    warehouse: number;
    /** Out with drivers now. */
    vehicle: number;
    /** Latest buying price per kg / piece. */
    unit_cost: number | null;
    value: number;
    today: {
        received: number;
        delivered: number;
        returned: number;
        lost: number;
    };
};

type Props = {
    today: string;
    stock: StockRow[];
    unsettled: UnsettledStock[];
    /** Today's drivers. */
    trips: Trip[];
    movements: StockMovement[];
};

type Action = 'return' | 'loss' | 'count';

const ACTIONS: {
    value: Action;
    title: string;
    hint: string;
    icon: LucideIcon;
    chip: string;
}[] = [
    {
        value: 'return',
        title: t('Stock returned'),
        hint: t('Unsold stock came back'),
        icon: Undo2,
        chip: 'bg-status-good/12 text-status-good-text',
    },
    {
        value: 'loss',
        title: t('Record a loss'),
        hint: t('Dead birds, weight loss, missing'),
        icon: PackageMinus,
        chip: 'bg-status-critical/12 text-status-critical-text',
    },
    {
        value: 'count',
        title: t('Count & correct'),
        hint: t('I counted the warehouse'),
        icon: ClipboardCheck,
        chip: 'bg-brand-orange/10 text-brand-orange',
    },
];

export default function Warehouse({
    stock,
    unsettled,
    trips,
    movements,
}: Props) {
    const [action, setAction] = useState<Action | null>(null);
    const [writingOff, setWritingOff] = useState<UnsettledStock | null>(null);

    const balances = Object.fromEntries(
        stock.map((row) => [row.poultry_type, row.warehouse]),
    ) as Record<PoultryType, number>;

    const close = (open: boolean) => !open && setAction(null);

    return (
        <Page
            eyebrow={t('Stock')}
            title={t('Warehouse')}
            description={t(
                'What is in the warehouse, what is still out with drivers, and everything that came in or went out.',
            )}
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Link href={warehouseDaily()}>
                            <CalendarDays />
                            {t('Daily stock report')}
                        </Link>
                    </Button>
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Link href={warehouseReport()}>
                            <BarChart3 />
                            {t('Overall stock report')}
                        </Link>
                    </Button>
                </div>
            }
        >
            {/* One big card per poultry type */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {stock.map((row) => (
                    <StockCard key={row.poultry_type} row={row} />
                ))}
            </div>

            {/* The three things a person does here */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {ACTIONS.map((a) => {
                    const Icon = a.icon;

                    return (
                        <button
                            key={a.value}
                            type="button"
                            onClick={() => setAction(a.value)}
                            className="flex min-h-20 items-center gap-3 rounded-2xl border bg-card p-4 text-start shadow-[0_1px_2px_rgba(11,21,48,0.04)] transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            <span
                                className={cn(
                                    'flex size-12 shrink-0 items-center justify-center rounded-xl',
                                    a.chip,
                                )}
                            >
                                <Icon className="size-6" aria-hidden="true" />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-base font-bold">
                                    {a.title}
                                </span>
                                <span className="block text-xs font-medium text-muted-foreground">
                                    {a.hint}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Stock that went out and is not accounted for yet */}
            {unsettled.length > 0 && (
                <Panel>
                    <PanelHeader
                        title={t('Still out with drivers')}
                        description={t(
                            'This stock went out and has not come back or been delivered. Say what happened to it.',
                        )}
                    />
                    <ul className="mt-4 divide-y border-t">
                        {unsettled.map((row) => (
                            <UnsettledRow
                                key={`${row.trip.id}-${row.poultry_type}`}
                                row={row}
                                onLoss={() => setWritingOff(row)}
                            />
                        ))}
                    </ul>
                </Panel>
            )}

            <MovementList movements={movements} />

            <ReturnDialog
                open={action === 'return'}
                onOpenChange={close}
                trips={trips}
            />
            <LossDialog
                open={action === 'loss'}
                onOpenChange={close}
                trips={trips}
            />
            <CountDialog
                open={action === 'count'}
                onOpenChange={close}
                balances={balances}
            />
            <SettleLossDialog
                row={writingOff}
                onClose={() => setWritingOff(null)}
            />
        </Page>
    );
}

function StockCard({ row }: { row: StockRow }) {
    const type = row.poultry_type;
    const info = POULTRY[type];
    const Icon = info.icon;
    const negative = row.warehouse < 0;

    const todayLine: { label: string; value: number; icon: LucideIcon }[] = [
        { label: t('Received'), value: row.today.received, icon: PackagePlus },
        {
            label: t('Delivered'),
            value: row.today.delivered,
            icon: CheckCircle2,
        },
        { label: t('Returned'), value: row.today.returned, icon: Undo2 },
        { label: t('Lost'), value: row.today.lost, icon: PackageMinus },
    ];

    return (
        <Panel className="p-5 sm:p-6">
            <div className="flex items-center gap-3">
                <span
                    className={cn(
                        'flex size-12 shrink-0 items-center justify-center rounded-xl',
                        info.chip,
                    )}
                >
                    <Icon className="size-6" aria-hidden="true" />
                </span>
                <h2 className="text-lg font-bold">{info.label}</h2>
            </div>

            {/* In the warehouse */}
            <div className="mt-5">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                    <WarehouseIcon className="size-4" aria-hidden="true" />
                    {t('In warehouse')}
                </p>
                <p
                    className={cn(
                        'mt-1 text-4xl leading-tight font-bold',
                        negative && 'text-status-critical-text',
                    )}
                >
                    {formatQty(type, row.warehouse)}
                </p>
                {negative ? (
                    <p className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-status-critical-text">
                        <AlertTriangle
                            className="mt-0.5 size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        {t(
                            'Below zero. Count the stock and press "Count & correct".',
                        )}
                    </p>
                ) : (
                    type === 'broiler' &&
                    row.warehouse > 0 && (
                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                            = {formatBaseQty(type, row.warehouse)}
                        </p>
                    )
                )}
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-muted/60 p-3">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Truck className="size-3.5" aria-hidden="true" />
                        {t('Out with drivers')}
                    </dt>
                    <dd className="mt-1 text-lg font-bold tabular-nums">
                        {formatQty(type, row.vehicle)}
                    </dd>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                    <dt className="text-xs font-semibold text-muted-foreground">
                        {t('Warehouse stock value')}
                    </dt>
                    <dd className="mt-1 text-lg font-bold tabular-nums">
                        {formatRupees(row.value)}
                    </dd>
                    <dd className="text-[11px] font-medium text-muted-foreground">
                        {row.unit_cost === null
                            ? t('No buying price yet')
                            : t('at :unit_cost:type', {
                                  unit_cost: formatTradeRate(
                                      type,
                                      row.unit_cost,
                                  ),
                                  type: rateSuffix(type),
                              })}
                    </dd>
                </div>
            </dl>

            {/* Today */}
            <div className="mt-5 border-t pt-4">
                <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {t('Today')}
                </p>
                <dl className="mt-2 grid gap-y-2">
                    {todayLine.map((item) => {
                        const ItemIcon = item.icon;

                        return (
                            <div
                                key={item.label}
                                className="flex items-center justify-between gap-2 text-sm"
                            >
                                <dt className="flex items-center gap-1.5 text-muted-foreground">
                                    <ItemIcon
                                        className="size-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    {item.label}
                                </dt>
                                <dd
                                    className={cn(
                                        'font-bold whitespace-nowrap tabular-nums',
                                        item.value === 0 &&
                                            'font-medium text-muted-foreground',
                                    )}
                                >
                                    {formatQty(type, item.value)}
                                </dd>
                            </div>
                        );
                    })}
                </dl>
            </div>
        </Panel>
    );
}

function UnsettledRow({
    row,
    onLoss,
}: {
    row: UnsettledStock;
    onLoss: () => void;
}) {
    const type = row.poultry_type;
    // Below zero: the driver delivered more than he collected or loaded.
    const short = row.quantity < 0;

    return (
        <li
            className={cn(
                'flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-6',
                short && 'bg-status-warning/[0.07]',
            )}
        >
            <div className="min-w-0 flex-1 basis-64">
                <p className="flex items-center gap-2 font-bold">
                    <Truck
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="truncate">{tripLabel(row.trip)}</span>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <TypeBadge type={type} />
                    <span className="text-base font-bold tabular-nums">
                        {formatQtyLong(type, Math.abs(row.quantity))}
                    </span>
                    {!short && (
                        <span className="text-sm text-muted-foreground">
                            {t('still on the vehicle')}
                        </span>
                    )}
                </div>
                {short && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-status-warning-text">
                        <AlertTriangle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <span>
                            {t(
                                ':quantity was delivered from warehouse stock. This driver gave customers more than he collected.',
                                {
                                    quantity: formatQty(
                                        type,
                                        Math.abs(row.quantity),
                                    ),
                                },
                            )}
                        </span>
                    </p>
                )}
            </div>

            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                {short ? (
                    <PostButton
                        action={WarehouseController.settle.form(row.trip.id)}
                        data={{ poultry_type: type, action: 'return' }}
                        className="h-11 rounded-xl font-semibold"
                    >
                        <ArrowDownToLine />
                        {t('Take it from the warehouse')}
                    </PostButton>
                ) : (
                    <>
                        {row.next_driver && (
                            <PostButton
                                action={WarehouseController.settle.form(
                                    row.trip.id,
                                )}
                                data={{
                                    poultry_type: type,
                                    action: 'handover',
                                }}
                                variant="outline"
                                className="h-11 rounded-xl bg-card font-semibold"
                            >
                                <ArrowRightLeft />
                                {t('Left on vehicle for :name', {
                                    name: row.next_driver,
                                })}
                            </PostButton>
                        )}
                        <Button
                            variant="outline"
                            onClick={onLoss}
                            className="h-11 rounded-xl bg-card font-semibold"
                        >
                            <PackageMinus />
                            {t('Record as loss')}
                        </Button>
                        <PostButton
                            action={WarehouseController.settle.form(
                                row.trip.id,
                            )}
                            data={{ poultry_type: type, action: 'return' }}
                            className="h-11 rounded-xl bg-status-good font-semibold text-white hover:bg-status-good/90"
                        >
                            <Undo2 />
                            {t('Returned to warehouse')}
                        </PostButton>
                    </>
                )}
            </div>
        </li>
    );
}

Warehouse.layout = {
    breadcrumbs: [{ title: t('Warehouse'), href: warehouseIndex() }],
};
