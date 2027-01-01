import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    QuantityInput,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import type { TypeStock } from '@/components/driver/vehicle-stock';
import { ManualBill } from '@/components/orders/manual-bill';
import { vehicleGap, VehicleGapNote } from '@/components/orders/vehicle-gap';
import { SplitNote } from '@/components/orders/split-note';
import { RateInput } from '@/components/purchasing/rate-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { PAY_METHODS } from '@/components/payments/methods';
import { t } from '@/lib/i18n';
import {
    deliveryWeight,
    formatBaseQty,
    formatDeliveryQty,
    POULTRY,
    rateSuffix,
    rateText,
    UNIT_LABEL,
    weightRuleText,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import type { Order, OrderItem } from '@/types/app';
import { cn } from '@/lib/utils';
import type { RouteFormDefinition } from '@/wayfinder';

/** What one trip still has of one type, in kg / pieces. */
export type TripStock = {
    trip_id: number;
    poultry_type: PoultryType;
    quantity: number;
    /** What its open orders still need, this one too. */
    to_deliver: number;
};

/**
 * "Delivered": how much was really handed over and how much money was taken.
 * Used on the Orders page and on the driver's screen (different `action`).
 */
export function DeliverDialog({
    order,
    onClose,
    action,
    stock,
    onVehicle,
    others = [],
}: {
    order: Order | null;
    onClose: () => void;
    /** What is on the driver's vehicle: no more than that can be delivered. The office has no limit. */
    stock?: TypeStock[];
    /** What every trip still has on its vehicle: only used to suggest the weight loss. */
    onVehicle?: TripStock[];
    /** The orders on the list: says which earlier stop got more or less than ordered. */
    others?: Order[];
    action: (orderId: number) => RouteFormDefinition<'post'>;
}) {
    return (
        <FormDialog
            open={order !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Mark as delivered')}
            description={
                order
                    ? t(':name · order :number', {
                          name: order.customer?.name ?? '',
                          number: order.number,
                      })
                    : ''
            }
            action={order ? action(order.id) : null}
            submitLabel={t('Save delivery')}
            formKey={order?.id}
        >
            {(errors) =>
                order && (
                    <DeliverFields
                        order={order}
                        errors={errors}
                        stock={stock}
                        onVehicle={onVehicle}
                        others={others}
                    />
                )
            }
        </FormDialog>
    );
}

function DeliverFields({
    order,
    errors,
    stock,
    onVehicle,
    others,
}: {
    order: Order;
    errors: Record<string, string>;
    stock?: TypeStock[];
    onVehicle?: TripStock[];
    others: Order[];
}) {
    /** What is left of this type in the vehicle (null = no limit). */
    const inVehicle = (item: OrderItem): number | null => {
        const row = stock?.find((s) => s.poultry_type === item.poultry_type);

        return row ? Math.max(0, row.on_vehicle) : null;
    };

    // Not more than there is, when there is less than ordered.
    const suggested = (item: OrderItem): number =>
        Math.min(item.quantity, inVehicle(item) || item.quantity);

    const [delivered, setDelivered] = useState<Record<number, number | null>>(
        () => Object.fromEntries(order.items.map((i) => [i.id, suggested(i)])),
    );

    // Counts the taps on "Give all of it": the box starts again with the new quantity.
    const [filled, setFilled] = useState(0);

    // The rates changed here (before the discount). Only these are sent.
    const [rates, setRates] = useState<Record<number, number | null>>({});

    /** What the customer pays per kg / piece, with the rate typed here. */
    const netRate = (item: OrderItem): number => {
        const rate = rates[item.id];

        return rate === undefined
            ? (item.net_rate ?? item.rate ?? 0)
            : Math.max(0, (rate ?? 0) - item.discount);
    };

    const sameType = (item: OrderItem): OrderItem[] =>
        order.items.filter((i) => i.poultry_type === item.poultry_type);

    const tripStock = (item: OrderItem): TripStock | undefined =>
        onVehicle?.find(
            (s) =>
                s.trip_id === order.trip_id &&
                s.poultry_type === item.poultry_type,
        );

    /** What is on the vehicle by the numbers, for a driver or the office (null = not known). */
    const known = (item: OrderItem): number | null =>
        inVehicle(item) ?? tripStock(item)?.quantity ?? null;

    /** What the open orders still need of this type, this one too (null = not known). */
    const toDeliver = (item: OrderItem): number | null =>
        stock?.find((s) => s.poultry_type === item.poultry_type)?.to_deliver ??
        tripStock(item)?.to_deliver ??
        null;

    /** The vehicle has more or less than this order, said once per type. */
    const gapOf = (item: OrderItem) => {
        const quantity = known(item);
        const needed = toDeliver(item);

        return sameType(item)[0].id !== item.id ||
            quantity === null ||
            needed === null
            ? null
            : vehicleGap(
                  order,
                  item.poultry_type,
                  { quantity, toDeliver: needed },
                  others.filter((o) => o.trip_id === order.trip_id),
              );
    };

    /** What the vehicle should still have of this type after this delivery (0 when not known). */
    const leftAfter = (item: OrderItem): number => {
        const on = known(item) ?? 0;
        const given = sameType(item).reduce(
            (sum, i) => sum + (delivered[i.id] ?? 0),
            0,
        );

        return on - given > 0.02 ? on - given : 0;
    };

    /** The weight loss when the vehicle had no more: what it should still have after this, or else what is short. */
    const suggestedLoss = (item: OrderItem): number =>
        leftAfter(item) ||
        Math.max(0, item.quantity - (delivered[item.id] ?? 0));

    /**
     * This is the last customer for this type and by the numbers there is still
     * some in the vehicle: it is there, or it is weight loss.
     */
    const isLeftOver = (item: OrderItem): boolean => {
        const needed = toDeliver(item);
        const lines = sameType(item);

        return (
            needed !== null &&
            delivered[item.id] !== null &&
            // Two lines of one type share what is left: asked once.
            lines[0].id === item.id &&
            needed - lines.reduce((sum, i) => sum + i.quantity, 0) <= 0.02 &&
            leftAfter(item) > 0
        );
    };

    /**
     * Is it weight loss? Not when the vehicle is empty by the numbers too: then
     * what is short of the order went to the customers before.
     */
    const asksLoss = (item: OrderItem): boolean =>
        isLeftOver(item) ||
        (isShort(item, delivered[item.id]) &&
            (known(item) === null || leftAfter(item) > 0));

    /** All that is left goes to this customer. */
    const giveAll = (item: OrderItem) => {
        setDelivered((d) => ({
            ...d,
            [item.id]: Number(((d[item.id] ?? 0) + leftAfter(item)).toFixed(2)),
        }));
        setFilled((n) => n + 1);
    };

    /** More than the vehicle has. The server refuses it too. */
    const tooMuch = (item: OrderItem): string | undefined => {
        const left = inVehicle(item);
        const given = order.items
            .filter((i) => i.poultry_type === item.poultry_type)
            .reduce((sum, i) => sum + (delivered[i.id] ?? 0), 0);

        // A few grams of rounding between maund and kg are fine.
        if (left === null || Number((given - left).toFixed(2)) <= 0.02) {
            return undefined;
        }

        return left < 0.01
            ? t('There is no :type left in the vehicle.', {
                  type: POULTRY[item.poultry_type].label,
              })
            : t('Only :left is left in the vehicle. You cannot deliver more.', {
                  left: formatDeliveryQty(
                      item.poultry_type,
                      left,
                      item.kg_per_maund,
                  ),
              });
    };

    // Only stock on a vehicle can turn out to be less than the order.
    const onTrip = (order.trip_id ?? order.trip?.id ?? null) !== null;

    const broiler = order.items.find((i) => i.poultry_type === 'broiler');

    const total = order.items.reduce(
        (sum, item) => sum + (delivered[item.id] ?? 0) * netRate(item),
        0,
    );

    // Another part of the same order is still on the road: what is short here goes with it.
    const nextPart = order.split?.others.find((o) =>
        ['needs_confirmation', 'pending', 'collected', 'in_transit'].includes(
            o.status,
        ),
    );
    const short = order.items.some((i) => isShort(i, delivered[i.id]));

    return (
        <>
            {order.split && (
                <div className="rounded-xl border bg-muted/30 p-3">
                    <SplitNote order={order} />
                    {nextPart && short && (
                        <p className="mt-2 text-sm font-semibold">
                            {t(
                                'If the vehicle has no more, :name brings what is missing. The loss stays with this trip.',
                                {
                                    name:
                                        nextPart.driver ?? t('another driver'),
                                },
                            )}
                        </p>
                    )}
                </div>
            )}
            <div className="grid gap-3">
                {order.items.map((item, i) => {
                    const gap = gapOf(item);

                    return (
                        <div
                            key={item.id}
                            className="grid gap-2 rounded-xl border bg-muted/30 p-3"
                        >
                            <input
                                type="hidden"
                                name={`items[${i}][id]`}
                                value={item.id}
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <TypeBadge type={item.poultry_type} />
                                <span className="text-xs font-medium text-muted-foreground">
                                    {t('Ordered :quantity:rate', {
                                        quantity: formatDeliveryQty(
                                            item.poultry_type,
                                            item.quantity,
                                            item.kg_per_maund,
                                        ),
                                        // The rate the customer pays, after any discount.
                                        rate:
                                            item.net_rate === null
                                                ? ''
                                                : ` · ${rateText(item.poultry_type, item.net_rate)}`,
                                    })}
                                </span>
                            </div>
                            {gap && (
                                <VehicleGapNote gap={gap}>
                                    {gap.gap > 0 && leftAfter(item) > 0 && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="mt-1 h-11 justify-self-start font-bold"
                                            onClick={() => giveAll(item)}
                                        >
                                            {t(
                                                'Give all of it to this customer',
                                            )}
                                        </Button>
                                    )}
                                </VehicleGapNote>
                            )}
                            <Field
                                label={t('Delivered')}
                                hint={
                                    inVehicle(item) !== null &&
                                    t('In the vehicle: :quantity', {
                                        quantity: formatDeliveryQty(
                                            item.poultry_type,
                                            inVehicle(item),
                                            item.kg_per_maund,
                                        ),
                                    })
                                }
                                error={
                                    tooMuch(item) ??
                                    errors[`items.${i}.delivered_quantity`] ??
                                    errors[`items.${i}.delivered_weight`]
                                }
                            >
                                <QuantityInput
                                    key={filled}
                                    type={item.poultry_type}
                                    name={`items[${i}][delivered_quantity]`}
                                    unitName={`items[${i}][unit]`}
                                    weightName={`items[${i}][delivered_weight]`}
                                    defaultValue={
                                        filled > 0
                                            ? delivered[item.id]
                                            : suggested(item)
                                    }
                                    delivery
                                    kgPerMaund={item.kg_per_maund}
                                    autoFocus={i === 0}
                                    onChange={(quantity) =>
                                        setDelivered((d) => ({
                                            ...d,
                                            [item.id]: quantity,
                                        }))
                                    }
                                />
                            </Field>
                            <Field
                                label={t('Rate (:value)', {
                                    value: rateSuffix(item.poultry_type).slice(
                                        1,
                                    ),
                                })}
                                error={errors[`items.${i}.rate`]}
                                hint={
                                    item.discount > 0 &&
                                    t(
                                        'The discount of :discount still comes off.',
                                        {
                                            discount: rateText(
                                                item.poultry_type,
                                                item.discount,
                                            ),
                                        },
                                    )
                                }
                            >
                                <RateInput
                                    type={item.poultry_type}
                                    // Without a name it is not sent: the order keeps its rate.
                                    name={
                                        rates[item.id] === undefined
                                            ? ''
                                            : `items[${i}][rate]`
                                    }
                                    min={0}
                                    submitBase
                                    required={item.rate !== null}
                                    defaultValue={item.rate}
                                    onChange={(rate) =>
                                        setRates((all) => ({
                                            ...all,
                                            [item.id]: rate,
                                        }))
                                    }
                                />
                            </Field>
                            {onTrip && asksLoss(item) && (
                                <NothingLeft
                                    name={`items[${i}][nothing_left]`}
                                    lossName={`items[${i}][lost_weight]`}
                                    unit={
                                        UNIT_LABEL[
                                            POULTRY[item.poultry_type].unit
                                        ]
                                    }
                                    loss={deliveryWeight(
                                        item.poultry_type,
                                        suggestedLoss(item),
                                        item.kg_per_maund,
                                    )}
                                    error={errors[`items.${i}.lost_weight`]}
                                    leftOver={isLeftOver(item)}
                                    missing={formatBaseQty(
                                        item.poultry_type,
                                        deliveryWeight(
                                            item.poultry_type,
                                            isLeftOver(item)
                                                ? leftAfter(item)
                                                : item.quantity -
                                                      (delivered[item.id] ?? 0),
                                            item.kg_per_maund,
                                        ),
                                    )}
                                />
                            )}
                        </div>
                    );
                })}
            </div>

            {broiler && (
                <p className="text-xs font-medium text-muted-foreground">
                    {weightRuleText(broiler.kg_per_maund)}{' '}
                    {t('The bill is for the full maund.')}
                </p>
            )}

            <ManualBill
                calculated={total}
                manual={order.manual_amount}
                error={errors.bill_amount}
            />

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Money received now')}
                    htmlFor="deliver-amount"
                    error={errors.amount_collected}
                    hint={t('Leave 0 if the customer will pay later.')}
                >
                    <div className="relative">
                        <RupeePrefix />
                        <Input
                            id="deliver-amount"
                            name="amount_collected"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="1"
                            defaultValue="0"
                            className={moneyInputClass}
                        />
                    </div>
                </Field>
                <Field label={t('Paid by')} error={errors.method}>
                    <Select name="method" defaultValue="cash">
                        <SelectTrigger className="h-12 w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {PAY_METHODS.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                    {t(m.label)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
            </div>
        </>
    );
}

/** Less than ordered was handed over (a few grams aside). */
function isShort(item: OrderItem, delivered: number | null): boolean {
    return delivered !== null && delivered < item.quantity - 0.01;
}

/**
 * Shown when less than the order was given, or when the last customer was served
 * and the vehicle should still have some. Ticked, it says the vehicle had no more: the kg in the box are saved as weight loss at once, and can be changed.
 * Left open, the rest stays in the vehicle and is weighed when it is unloaded.
 */
function NothingLeft({
    name,
    lossName,
    unit,
    loss,
    missing,
    leftOver,
    error,
}: {
    name: string;
    lossName: string;
    unit: string;
    /** The weight loss by the numbers, in kg on the scale (or pieces). */
    loss: number;
    /** What is short of the order, or with `leftOver` what should still be in the vehicle. */
    missing: string;
    leftOver: boolean;
    error?: string;
}) {
    const [on, setOn] = useState(false);
    // null = nothing typed: the box follows the delivered kg.
    const [typed, setTyped] = useState<string | null>(null);

    return (
        <div
            className={cn(
                'grid gap-3 rounded-xl border bg-card p-3',
                on && 'border-status-warning bg-status-warning/10',
            )}
        >
            <label className="flex cursor-pointer items-start gap-3">
                <Checkbox
                    className="mt-0.5 size-5"
                    checked={on}
                    onCheckedChange={(checked) => setOn(checked === true)}
                />
                <span>
                    <span className="block text-sm font-semibold">
                        {leftOver
                            ? t(
                                  'The vehicle is empty: :missing is weight loss',
                                  {
                                      missing,
                                  },
                              )
                            : t('The vehicle had no more (:missing short)', {
                                  missing,
                              })}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                        {leftOver
                            ? t(
                                  'By the numbers :missing should still be in the vehicle. Leave this open if it is there: it goes back to the warehouse.',
                                  { missing },
                              )
                            : t(
                                  'What is missing is saved as weight loss. Leave this open if the rest is still in the vehicle.',
                              )}
                    </span>
                </span>
            </label>
            {on && (
                <>
                    <input type="hidden" name={name} value="1" />
                    <Field
                        label={t('Weight loss')}
                        error={error}
                        hint={t(
                            'Change it if the loss was different. The rest stays in the vehicle.',
                        )}
                    >
                        <div className="flex items-center gap-2">
                            <Input
                                name={lossName}
                                aria-label={t('Weight loss')}
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="0.01"
                                required
                                value={typed ?? String(Number(loss.toFixed(2)))}
                                onChange={(e) => setTyped(e.target.value)}
                                className="h-12 min-w-0 flex-1 text-lg font-bold tabular-nums md:text-lg"
                            />
                            <span className="flex h-12 min-w-16 shrink-0 items-center justify-center rounded-lg border bg-muted px-3 text-sm font-bold text-muted-foreground">
                                {unit}
                            </span>
                        </div>
                    </Field>
                </>
            )}
        </div>
    );
}
