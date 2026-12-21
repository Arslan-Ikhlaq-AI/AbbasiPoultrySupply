import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    ArrowDown,
    ArrowRightLeft,
    ArrowUp,
    CheckCircle2,
    ClipboardCheck,
    History,
    Minus,
    PackageCheck,
    PackagePlus,
    Truck,
    Undo2,
    UserRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { EmptyState, TypeBadge } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { formatDayShort, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { StockMovement, StockMovementType } from '@/types/app';

export const MOVEMENT: Record<
    StockMovementType,
    { icon: LucideIcon; label: string; chip: string }
> = {
    collected: {
        icon: PackageCheck,
        label: t('Collected'),
        chip: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
    },
    stocked: {
        icon: PackagePlus,
        label: t('Bought'),
        chip: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
    },
    delivered: {
        icon: CheckCircle2,
        label: t('Delivered'),
        chip: 'bg-status-good/12 text-status-good-text',
    },
    loaded: {
        icon: Truck,
        label: t('Loaded'),
        chip: 'bg-muted text-muted-foreground',
    },
    returned: {
        icon: Undo2,
        label: t('Returned'),
        chip: 'bg-status-good/12 text-status-good-text',
    },
    loss: {
        icon: AlertTriangle,
        label: t('Loss'),
        chip: 'bg-status-critical/12 text-status-critical-text',
    },
    adjustment: {
        icon: ClipboardCheck,
        label: t('Corrected'),
        chip: 'bg-status-warning/20 text-status-warning-text',
    },
    handover: {
        icon: ArrowRightLeft,
        label: t('Handed over'),
        chip: 'bg-brand-orange/12 text-brand-orange',
    },
    vendor_return: {
        icon: Undo2,
        label: t('Given back to vendor'),
        chip: 'bg-brand-orange/12 text-brand-orange',
    },
};

const MOVEMENT_ORDER: StockMovementType[] = [
    'collected',
    'stocked',
    'delivered',
    'loaded',
    'returned',
    'loss',
    'adjustment',
    'handover',
    'vendor_return',
];

function Chip({
    selected,
    onClick,
    children,
}: {
    selected: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            aria-pressed={selected}
            onClick={onClick}
            className={cn(
                'flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card text-muted-foreground hover:bg-muted',
            )}
        >
            {children}
        </button>
    );
}

/** History of everything that changed the stock, newest first. */
export function MovementList({ movements }: { movements: StockMovement[] }) {
    const [poultry, setPoultry] = useState<PoultryType | 'all'>('all');
    const [kind, setKind] = useState<StockMovementType | 'all'>('all');

    // Only offer the movement types that are really in the list.
    const kinds = MOVEMENT_ORDER.filter((k) =>
        movements.some((m) => m.type === k),
    );
    const activeKind = kind !== 'all' && kinds.includes(kind) ? kind : 'all';

    const visible = movements.filter(
        (m) =>
            (poultry === 'all' || m.poultry_type === poultry) &&
            (activeKind === 'all' || m.type === activeKind),
    );

    return (
        <Panel>
            <PanelHeader
                title={t('Stock movements')}
                description={t(
                    'Everything that changed the stock. Newest first, last 100.',
                )}
            />

            {movements.length === 0 ? (
                <EmptyState
                    icon={History}
                    title={t('Nothing has moved yet')}
                    description={t(
                        'Purchases, deliveries, returns and losses will show here.',
                    )}
                    className="m-4 sm:m-6"
                />
            ) : (
                <>
                    <div className="flex flex-col gap-2 px-4 pt-4 sm:px-6">
                        <div
                            className="flex flex-wrap items-center gap-2"
                            role="group"
                            aria-label={t('Show one poultry type')}
                        >
                            <Chip
                                selected={poultry === 'all'}
                                onClick={() => setPoultry('all')}
                            >
                                {t('All types')}
                            </Chip>
                            {POULTRY_TYPES.map((t) => {
                                const Icon = t.icon;

                                return (
                                    <Chip
                                        key={t.value}
                                        selected={poultry === t.value}
                                        onClick={() => setPoultry(t.value)}
                                    >
                                        <Icon
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                        {t.label}
                                    </Chip>
                                );
                            })}
                        </div>
                        <div
                            className="flex flex-wrap items-center gap-2"
                            role="group"
                            aria-label={t('Show one kind of movement')}
                        >
                            <Chip
                                selected={activeKind === 'all'}
                                onClick={() => setKind('all')}
                            >
                                {t('Everything')}
                            </Chip>
                            {kinds.map((k) => {
                                const Icon = MOVEMENT[k].icon;

                                return (
                                    <Chip
                                        key={k}
                                        selected={activeKind === k}
                                        onClick={() => setKind(k)}
                                    >
                                        <Icon
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                        {MOVEMENT[k].label}
                                    </Chip>
                                );
                            })}
                        </div>
                    </div>

                    {visible.length === 0 ? (
                        <EmptyState
                            icon={History}
                            title={t('Nothing in this list')}
                            description={t(
                                'Choose another button above to see more.',
                            )}
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <ul className="mt-4 divide-y border-t">
                            {visible.map((movement) => (
                                <MovementRow
                                    key={movement.id}
                                    movement={movement}
                                />
                            ))}
                        </ul>
                    )}
                </>
            )}
        </Panel>
    );
}

function MovementRow({ movement }: { movement: StockMovement }) {
    const info = MOVEMENT[movement.type];
    const Icon = info.icon;
    const type = movement.poultry_type;

    return (
        <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-4 sm:px-6">
            <span
                className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                    info.chip,
                )}
            >
                <Icon className="size-5" aria-hidden="true" />
            </span>

            {/* What happened */}
            <div className="min-w-0 flex-1 basis-52">
                <p className="font-bold">{t(movement.type_label)}</p>
                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    {formatDayShort(movement.date.slice(0, 10))}
                    {movement.created_at &&
                        ` · ${formatTime(movement.created_at)}`}
                </p>
                {movement.trip && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold">
                        <Truck
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <span className="truncate">{movement.trip.label}</span>
                    </p>
                )}
                {movement.reason && (
                    <p className="mt-1 text-xs text-muted-foreground italic">
                        {t(movement.reason)}
                    </p>
                )}
            </div>

            {/* How much */}
            <div className="flex basis-36 flex-col items-start gap-1.5">
                <TypeBadge type={type} />
                <span className="text-base font-bold tabular-nums">
                    {formatQty(type, movement.quantity)}
                </span>
            </div>

            {/* What it did to the warehouse, and who did it */}
            <div className="flex basis-48 flex-col items-start gap-1.5 sm:items-end sm:text-end">
                <WarehouseChange
                    type={type}
                    change={movement.warehouse_change}
                />
                {movement.created_by && (
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <UserRound className="size-3.5" aria-hidden="true" />
                        {movement.created_by.name}
                    </span>
                )}
            </div>
        </li>
    );
}

/** "+50 kg" (green, up) / "-50 kg" (red, down) / "No change". */
export function WarehouseChange({
    type,
    change,
}: {
    type: PoultryType;
    change: number;
}) {
    if (change === 0) {
        return (
            <span className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-muted-foreground">
                <Minus className="size-3.5" aria-hidden="true" />
                {t('Warehouse: no change')}
            </span>
        );
    }

    const up = change > 0;
    const Icon = up ? ArrowUp : ArrowDown;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 text-sm font-bold whitespace-nowrap tabular-nums',
                up ? 'text-status-good-text' : 'text-status-critical-text',
            )}
        >
            <Icon className="size-4" aria-hidden="true" />
            <span className="sr-only">
                {up ? t('Added to warehouse:') : t('Taken from warehouse:')}
            </span>
            <span aria-hidden="true">
                {up ? t('Warehouse +') : t('Warehouse −')}
            </span>
            {formatQty(type, Math.abs(change))}
        </span>
    );
}
