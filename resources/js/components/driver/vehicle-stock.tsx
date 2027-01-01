import type { LucideIcon } from 'lucide-react';
import {
    CheckCircle2,
    PackageCheck,
    TriangleAlert,
    Truck,
    Undo2,
    Users,
    Warehouse,
} from 'lucide-react';
import { TypeBadge } from '@/components/app';
import { MaundKgHeading } from '@/components/app/maund-kg';
import { formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    deliveryWeight,
    formatBaseQty,
    formatSlashQty,
    KG_PER_MAUND,
    POULTRY,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/** One type on the vehicle, in kg / pieces: what came on, what went off, what is left. */
export type TypeStock = {
    poultry_type: PoultryType;
    collected: number;
    /** kg between what was collected (40 a maund) and what customers get for it. */
    standard_loss: number;
    loaded: number;
    taken_over: number;
    delivered: number;
    /** `delivered` as kg on the customers' scales. */
    delivered_weight: number;
    returned: number;
    /** Taken on guarantee, not sold, given back to the vendor. */
    vendor_return: number;
    lost: number;
    /** `lost` as kg on the customer's scale. */
    lost_weight: number;
    handed_over: number;
    /** Negative = more was delivered than was collected or loaded. */
    on_vehicle: number;
    to_collect: number;
    to_deliver: number;
    to_deliver_weight: number;
};

/** Something that changed what is on the vehicle, with what was left after it. */
export type StockStep = {
    id: string;
    kind:
        | 'collected'
        | 'loaded'
        | 'taken_over'
        | 'delivered'
        | 'returned'
        | 'loss'
        | 'vendor_return'
        | 'handed_over';
    name: string | null;
    at: string | null;
    /** `weight`: the same on the customer's scale. */
    changes: { poultry_type: PoultryType; quantity: number; weight: number }[];
    left: { poultry_type: PoultryType; quantity: number }[];
};

export type VehicleStock = { types: TypeStock[]; steps: StockStep[] };

const STEPS: Record<StockStep['kind'], { label: string; icon: LucideIcon }> = {
    collected: { label: t('Collected from vendor'), icon: PackageCheck },
    loaded: { label: t('Loaded from warehouse'), icon: Warehouse },
    taken_over: { label: t('Taken over from another driver'), icon: Users },
    delivered: { label: t('Delivered'), icon: CheckCircle2 },
    returned: { label: t('Returned to warehouse'), icon: Undo2 },
    vendor_return: { label: t('Given back to vendor'), icon: Undo2 },
    loss: { label: t('Lost'), icon: TriangleAlert },
    handed_over: { label: t('Given to another driver'), icon: Users },
};

/** What is in the vehicle now, how it adds up, and what was left after every order. */
export function VehicleStockDetails({ stock }: { stock: VehicleStock }) {
    const rows = stock.types.filter(
        (row) =>
            row.to_collect > 0 ||
            row.to_deliver > 0 ||
            stock.steps.some((step) =>
                step.left.some((l) => l.poultry_type === row.poultry_type),
            ),
    );

    return (
        <div className="grid gap-4">
            <section className="grid gap-3 rounded-2xl border-2 border-brand-orange bg-card p-4">
                <h2 className="flex items-center gap-2.5 text-xl font-bold">
                    <Truck
                        className="size-6 shrink-0 text-brand-orange"
                        aria-hidden="true"
                    />
                    {t('In your vehicle now')}
                </h2>
                <div className="grid grid-cols-2 gap-2">
                    {stock.types.map((row) => (
                        <div
                            key={row.poultry_type}
                            className={cn(
                                'min-w-0 rounded-xl p-3',
                                row.poultry_type === 'broiler' && 'col-span-2',
                                row.on_vehicle < 0
                                    ? 'bg-destructive/12 text-destructive'
                                    : POULTRY[row.poultry_type].chip,
                            )}
                        >
                            <p className="flex flex-wrap items-center justify-between gap-x-3 text-sm font-bold">
                                {POULTRY[row.poultry_type].label}
                                <MaundKgHeading type={row.poultry_type} />
                            </p>
                            <p
                                className={cn(
                                    'text-lg leading-snug font-bold tabular-nums',
                                    row.on_vehicle >= 0 && 'text-foreground',
                                )}
                            >
                                <bdi>
                                    {formatSlashQty(
                                        row.poultry_type,
                                        row.on_vehicle,
                                        deliveryWeight(
                                            row.poultry_type,
                                            row.on_vehicle,
                                        ),
                                    )}
                                </bdi>
                            </p>
                        </div>
                    ))}
                </div>
                {rows.length === 0 && (
                    <p className="text-base text-muted-foreground">
                        {t('Nothing in the vehicle yet.')}
                    </p>
                )}
            </section>

            {rows.map((row) => (
                <TypeTotals key={row.poultry_type} row={row} />
            ))}

            {stock.steps.length > 0 && (
                <>
                    <h3 className="mt-1 text-lg font-bold">
                        {t('Left after every order')}
                    </h3>
                    <ol className="grid gap-3">
                        {stock.steps.map((step) => (
                            <Step key={step.id} step={step} />
                        ))}
                    </ol>
                </>
            )}
        </div>
    );
}

function TypeTotals({ row }: { row: TypeStock }) {
    const type = row.poultry_type;
    const short = row.on_vehicle < 0;

    return (
        <section className="grid gap-2 rounded-xl border p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3">
                <TypeBadge type={type} className="px-3 py-1.5 text-sm" />
                <MaundKgHeading type={type} className="font-bold" />
            </div>
            <Line
                label={t('Collected from vendors')}
                type={type}
                sign="+"
                value={row.collected}
                always
            />
            <Line
                label={t('Loaded from warehouse')}
                type={type}
                sign="+"
                value={row.loaded}
                always
            />
            <Line
                label={t('Taken over from another driver')}
                type={type}
                sign="+"
                value={row.taken_over}
                delivery
            />
            {row.standard_loss > 0 && (
                <p className="flex items-center justify-between gap-3 text-base">
                    <span className="text-muted-foreground">
                        {t('Weight loss on the way')}
                    </span>
                    <bdi className="font-bold whitespace-nowrap tabular-nums">
                        − {formatBaseQty(type, row.standard_loss)}
                    </bdi>
                </p>
            )}
            <Line
                label={t('Delivered')}
                type={type}
                sign="−"
                value={row.delivered}
                weight={row.delivered_weight}
                always
                delivery
            />
            <Line
                label={t('Returned to warehouse')}
                type={type}
                sign="−"
                value={row.returned}
                delivery
            />
            <Line
                label={t('Given back to vendor')}
                type={type}
                sign="−"
                value={row.vendor_return}
                delivery
            />
            <Line
                label={t('Lost')}
                type={type}
                sign="−"
                value={row.lost}
                weight={row.lost_weight}
                delivery
            />
            <Line
                label={t('Given to another driver')}
                type={type}
                sign="−"
                value={row.handed_over}
                delivery
            />
            <p
                className={cn(
                    'flex items-center justify-between gap-3 border-t pt-2 text-lg font-bold',
                    short && 'text-destructive',
                )}
            >
                {t('Left in vehicle')}
                <bdi className="whitespace-nowrap tabular-nums">
                    {formatSlashQty(
                        type,
                        row.on_vehicle,
                        deliveryWeight(type, row.on_vehicle),
                    )}
                </bdi>
            </p>
            <Line
                label={t('Still to collect')}
                type={type}
                value={row.to_collect}
            />
            <Line
                label={t('Still to deliver')}
                type={type}
                value={row.to_deliver}
                weight={row.to_deliver_weight}
                delivery
            />
            {POULTRY[type].unit === 'kg' &&
                row.standard_loss + row.lost_weight > 0 && (
                    <p className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-base font-bold">
                        {t('Weight loss in all')}
                        <bdi className="whitespace-nowrap tabular-nums">
                            {formatBaseQty(
                                type,
                                row.standard_loss + row.lost_weight,
                            )}
                        </bdi>
                    </p>
                )}
            {type === 'broiler' && (
                <p className="text-sm text-muted-foreground">
                    {t(
                        '1 maund of broiler is :bought kg from the vendor. The kg to the customer is set for each customer.',
                        { bought: KG_PER_MAUND },
                    )}
                </p>
            )}
            {short && (
                <p className="flex items-start gap-2 rounded-lg bg-destructive/12 p-3 text-base font-semibold text-destructive">
                    <TriangleAlert
                        className="mt-0.5 size-5 shrink-0"
                        aria-hidden="true"
                    />
                    {t(
                        'More was delivered than was collected or loaded. Tell the office.',
                    )}
                </p>
            )}
        </section>
    );
}

/**
 * One figure; left out when it is zero, unless it is always worth saying.
 * With `delivery` broiler shows what it weighs after the road (`weight`, or
 * 38 kg a maund): everything but what was just collected from a vendor or the
 * warehouse.
 */
function Line({
    label,
    type,
    value,
    weight,
    sign,
    always = false,
    delivery = false,
    heading = false,
}: {
    label: string;
    type: PoultryType;
    value: number;
    weight?: number;
    sign?: '+' | '−';
    always?: boolean;
    delivery?: boolean;
    /** Says "Maund / Kg" beside the label, where no heading stands above. */
    heading?: boolean;
}) {
    if (value === 0 && !always) {
        return null;
    }

    return (
        <p className="flex items-center justify-between gap-3 text-base">
            <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
                {label}
                {heading && <MaundKgHeading type={type} />}
            </span>
            <bdi className="font-bold whitespace-nowrap tabular-nums">
                {sign && value !== 0 && `${sign} `}
                {formatSlashQty(
                    type,
                    value,
                    delivery ? (weight ?? deliveryWeight(type, value)) : value,
                )}
            </bdi>
        </p>
    );
}

function Step({ step }: { step: StockStep }) {
    const { label, icon: Icon } = STEPS[step.kind];

    return (
        <li className="grid gap-2.5 rounded-xl border p-3 sm:p-4">
            <div className="flex items-center gap-3">
                <Icon
                    className={cn(
                        'size-6 shrink-0',
                        step.kind === 'delivered'
                            ? 'text-status-good'
                            : 'text-primary',
                    )}
                    aria-hidden="true"
                />
                <div className="min-w-0">
                    <p className="text-lg leading-tight font-bold">
                        {step.name ?? label}
                    </p>
                    <p className="text-sm text-muted-foreground">
                        {[step.name && label, step.at && formatTime(step.at)]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                </div>
            </div>
            {step.changes.map((change, i) => (
                <p
                    key={i}
                    className="flex items-center justify-between gap-3 text-base font-bold"
                >
                    <span className="flex flex-wrap items-center gap-x-2">
                        <TypeBadge type={change.poultry_type} />
                        <MaundKgHeading type={change.poultry_type} />
                    </span>
                    <bdi
                        className={cn(
                            'whitespace-nowrap tabular-nums',
                            change.quantity < 0
                                ? 'text-destructive'
                                : 'text-status-good-text',
                        )}
                    >
                        {change.quantity < 0 ? '−' : '+'}{' '}
                        {formatSlashQty(
                            change.poultry_type,
                            Math.abs(change.quantity),
                            step.kind === 'collected' || step.kind === 'loaded'
                                ? Math.abs(change.quantity)
                                : change.weight,
                        )}
                    </bdi>
                </p>
            ))}
            <div className="grid gap-1 rounded-lg bg-muted p-3">
                <p className="text-sm font-bold">{t('Left in vehicle')}</p>
                {step.left.map((left) => (
                    <Line
                        key={left.poultry_type}
                        label={POULTRY[left.poultry_type].label}
                        type={left.poultry_type}
                        value={left.quantity}
                        always
                        delivery
                        heading
                    />
                ))}
            </div>
        </li>
    );
}
