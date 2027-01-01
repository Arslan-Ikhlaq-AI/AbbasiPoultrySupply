import {
    ArrowRightLeft,
    HandHelping,
    Split,
    TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Pill } from '@/components/app';
import { t } from '@/lib/i18n';
import { formatDeliveryQty } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Order, OrderCover, OrderSplit } from '@/types/app';

/** "Part 1 of 2": the customer's order comes with more than one driver. */
export function SplitPill({ split }: { split?: OrderSplit | null }) {
    return split && split.parts > 1 ? (
        <Pill tone="info" icon={Split}>
            {t('Part :part of :parts', {
                part: split.part,
                parts: split.parts,
            })}
        </Pill>
    ) : null;
}

/**
 * Who brings the other parts of the order, what one driver gives for another,
 * and what is still missing. `driver` = said to the driver of this order.
 */
export function SplitNote({
    order,
    driver = false,
    className,
}: {
    order: Pick<Order, 'split'> & {
        items: { poultry_type: string; kg_per_maund?: number }[];
    };
    driver?: boolean;
    className?: string;
}) {
    const { split } = order;

    if (!split) {
        return null;
    }

    const qty = (row: {
        poultry_type: OrderCover['poultry_type'];
        quantity: number;
    }) =>
        formatDeliveryQty(
            row.poultry_type,
            row.quantity,
            order.items.find((i) => i.poultry_type === row.poultry_type)
                ?.kg_per_maund,
        );
    const nobody = t('another driver');

    return (
        <ul
            className={cn(
                'grid gap-1',
                driver ? 'text-base' : 'text-xs',
                className,
            )}
        >
            {split.others.map((other) => (
                <Line key={other.order_id} icon={Split}>
                    {t(':number: :quantity with :name', {
                        number: other.number,
                        quantity: other.items.map(qty).join(', '),
                        name: other.driver ?? t('no driver yet'),
                    })}
                </Line>
            ))}
            {split.gives.map((cover, i) => (
                <Line key={`gives-${i}`} icon={HandHelping} tone="info">
                    {cover.given === null
                        ? t(
                              driver
                                  ? ':quantity of this is for :name, who was short here. It is not your own loss.'
                                  : ':quantity of this is for :name, who was short here. It is not the loss of this driver.',
                              {
                                  quantity: qty(cover),
                                  name: cover.driver ?? nobody,
                              },
                          )
                        : t(
                              ':quantity was given for :name, who was short here. It is not the loss of this driver.',
                              {
                                  quantity: qty({
                                      ...cover,
                                      quantity: cover.given,
                                  }),
                                  name: cover.driver ?? nobody,
                              },
                          )}
                </Line>
            ))}
            {split.covered.map((cover, i) => (
                <Line key={`covered-${i}`} icon={ArrowRightLeft} tone="info">
                    {cover.given === null
                        ? t(
                              ':quantity was short here. :name brings it. The loss stays with this trip.',
                              {
                                  quantity: qty(cover),
                                  name: cover.driver ?? nobody,
                              },
                          )
                        : t(
                              ':quantity was short here. :name gave it. The loss stays with this trip.',
                              {
                                  quantity: qty({
                                      ...cover,
                                      quantity: cover.given,
                                  }),
                                  name: cover.driver ?? nobody,
                              },
                          )}
                </Line>
            ))}
            {split.rest.map((rest) => (
                <Line key={rest.item_id} icon={TriangleAlert} tone="warning">
                    {t(':quantity is missing. Nobody brings it yet.', {
                        quantity: qty(rest),
                    })}
                </Line>
            ))}
        </ul>
    );
}

function Line({
    icon: Icon,
    tone,
    children,
}: {
    icon: LucideIcon;
    tone?: 'info' | 'warning';
    children: ReactNode;
}) {
    return (
        <li
            className={cn(
                'flex items-start gap-1.5 font-medium text-muted-foreground',
                tone === 'info' &&
                    'font-semibold text-brand-blue dark:text-blue-300',
                tone === 'warning' && 'font-semibold text-status-warning-text',
            )}
        >
            <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{children}</span>
        </li>
    );
}
