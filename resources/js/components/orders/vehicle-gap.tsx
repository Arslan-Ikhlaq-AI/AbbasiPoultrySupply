import { Info } from 'lucide-react';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, formatQty } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import type { Order, OrderItem } from '@/types/app';

/** A few grams of rounding between maund and kg are not a difference. */
const ROUNDING = 0.02;

/** The vehicle does not have what this order asks for, and which stops made it so. */
export type VehicleGap = {
    type: PoultryType;
    /** In kg / pieces. Above zero = the vehicle has more than the order, below = less. */
    gap: number;
    kgPerMaund: number;
    /** Stops that got more (when there is less now) or less (when there is more now). */
    because: { id: number; name: string; quantity: number }[];
    /** Less now because it was given at an earlier stop for another driver: not this driver's loss. */
    forOthers: { id: number; name: string; driver: string; quantity: number }[];
};

/** How much more (above zero) or less than the order a finished stop got. */
export function deliveredGap(order: Order, item: OrderItem): number {
    const got = order.status === 'failed' ? 0 : (item.delivered_quantity ?? 0);
    const gap = got - item.quantity;

    return Math.abs(gap) > ROUNDING ? gap : 0;
}

/**
 * An earlier customer got a bit extra, so less is left for this one; or they
 * took less, so more is left for the last one. More is only said at the last
 * stop for the type: before it, the rest belongs to the next customers.
 */
export function vehicleGap(
    order: Order,
    type: PoultryType,
    /** What the vehicle has of the type and still has to deliver, this order too. */
    stock: { quantity: number; toDeliver: number } | null,
    /** The other orders on the same trip. */
    others: Order[],
): VehicleGap | null {
    const lines = order.items.filter((i) => i.poultry_type === type);

    if (stock === null || stock.quantity < 0.01 || lines.length === 0) {
        return null;
    }

    const ordered = lines.reduce((sum, i) => sum + i.quantity, 0);
    const gap = stock.quantity - ordered;

    if (
        Math.abs(gap) <= ROUNDING ||
        (gap > 0 && stock.toDeliver - ordered > ROUNDING)
    ) {
        return null;
    }

    const because = others
        .filter(
            (o) =>
                o.id !== order.id &&
                ['delivered', 'partially_delivered', 'failed'].includes(
                    o.status,
                ),
        )
        .map((o) => ({
            id: o.id,
            name: o.customer?.name ?? o.number,
            quantity: o.items
                .filter((i) => i.poultry_type === type)
                .reduce((sum, i) => sum + deliveredGap(o, i), 0),
        }))
        .filter((o) => (gap < 0 ? o.quantity > 0 : o.quantity < 0));

    const forOthers =
        gap > 0
            ? []
            : others.flatMap((o) =>
                  (o.split?.gives ?? [])
                      .filter((c) => c.poultry_type === type && c.given)
                      .map((c) => ({
                          id: o.id,
                          name: o.customer?.name ?? o.number,
                          driver: c.driver ?? t('another driver'),
                          quantity: c.given ?? 0,
                      })),
              );

    return {
        type,
        gap,
        kgPerMaund: lines[0].kg_per_maund,
        because,
        forOthers,
    };
}

/** Says how the vehicle differs from the order, and who got more or less before. */
export function VehicleGapNote({
    gap,
    children,
}: {
    gap: VehicleGap;
    children?: React.ReactNode;
}) {
    const quantity = formatDeliveryQty(
        gap.type,
        Math.abs(gap.gap),
        gap.kgPerMaund,
    );

    return (
        <div className="flex items-start gap-2.5 rounded-xl border border-status-warning bg-status-warning/10 p-3">
            <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="grid min-w-0 flex-1 gap-1 text-sm">
                <p className="font-semibold">
                    {gap.gap < 0
                        ? t('The vehicle has :quantity less than this order.', {
                              quantity,
                          })
                        : t('The vehicle has :quantity more than this order.', {
                              quantity,
                          })}
                </p>
                {gap.because.map((stop) => (
                    <p key={stop.id} className="text-muted-foreground">
                        {gap.gap < 0
                            ? t(':name got :quantity more than ordered.', {
                                  name: stop.name,
                                  quantity: formatQty(gap.type, stop.quantity),
                              })
                            : t(':name got :quantity less than ordered.', {
                                  name: stop.name,
                                  quantity: formatQty(gap.type, -stop.quantity),
                              })}
                    </p>
                ))}
                {gap.forOthers.map((stop, i) => (
                    <p key={`for-${i}`} className="font-semibold">
                        {t(
                            ':quantity was given to :name for :driver. That is not your own loss.',
                            {
                                quantity: formatQty(gap.type, stop.quantity),
                                name: stop.name,
                                driver: stop.driver,
                            },
                        )}
                    </p>
                ))}
                {children}
            </div>
        </div>
    );
}
