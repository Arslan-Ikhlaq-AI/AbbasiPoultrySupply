import { useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import { Field, FormDialog, QuantityInput, TypeBadge } from '@/components/app';
import { TripSelect } from '@/components/fleet/trip-select';
import { t } from '@/lib/i18n';
import { formatDeliveryQty } from '@/lib/poultry';
import type { Order, OrderItem, Trip } from '@/types/app';

type Props = {
    /** null = closed. */
    order: Order | null;
    trips: Trip[];
    onClose: () => void;
};

const title = (order: Order | null) =>
    order
        ? t(':name · order :number', {
              name: order.customer?.name ?? '',
              number: order.number,
          })
        : '';

/** "8 maund: 6 with this driver, 2 with that one." */
export function SplitOrderDialog({
    order,
    trips,
    suggested = 0,
    onClose,
}: Props & {
    /** Kg that are too much for the vehicle: filled in for the other driver. */
    suggested?: number;
}) {
    return (
        <FormDialog
            open={order !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Split this order')}
            description={title(order)}
            action={order ? OrderController.split.form(order.id) : null}
            submitLabel={t('Split')}
            formKey={order?.id}
        >
            {(errors) =>
                order && (
                    <>
                        <p className="text-sm text-muted-foreground">
                            {t(
                                'The customer gets the order from two drivers. Each part is its own delivery, with its own bill and its own loss.',
                            )}
                        </p>
                        {order.items.map((item, i) => (
                            <SplitLine
                                key={item.id}
                                item={item}
                                index={i}
                                driver={order.trip?.driver.name ?? null}
                                start={
                                    item.poultry_type === 'broiler' &&
                                    suggested > 0 &&
                                    suggested < item.quantity
                                        ? suggested
                                        : null
                                }
                                error={errors[`items.${i}.quantity`]}
                            />
                        ))}
                        <Field
                            label={t('Who brings the second part?')}
                            htmlFor="split-trip"
                            error={errors.trip_id}
                        >
                            <TripSelect
                                id="split-trip"
                                name="trip_id"
                                trips={trips}
                                except={order.trip_id ?? order.trip?.id}
                                nobody
                            />
                        </Field>
                    </>
                )
            }
        </FormDialog>
    );
}

function SplitLine({
    item,
    index,
    driver,
    start,
    error,
}: {
    item: OrderItem;
    index: number;
    driver: string | null;
    start: number | null;
    error?: string;
}) {
    const [moves, setMoves] = useState<number | null>(start);
    const stays = Number((item.quantity - (moves ?? 0)).toFixed(2));
    const qty = (quantity: number) =>
        formatDeliveryQty(item.poultry_type, quantity, item.kg_per_maund);

    return (
        <div className="grid gap-2 rounded-xl border bg-muted/30 p-3">
            <input type="hidden" name={`items[${index}][id]`} value={item.id} />
            <input
                type="hidden"
                name={`items[${index}][poultry_type]`}
                value={item.poultry_type}
            />
            <p className="flex flex-wrap items-center justify-between gap-2">
                <TypeBadge type={item.poultry_type} />
                <span className="text-xs font-medium text-muted-foreground">
                    {t('Ordered :quantity', { quantity: qty(item.quantity) })}
                </span>
            </p>
            <Field
                label={t('Goes with the second driver')}
                htmlFor={`split-${item.id}`}
                error={
                    stays < -0.02 ? t('That is more than was ordered.') : error
                }
            >
                <QuantityInput
                    id={`split-${item.id}`}
                    type={item.poultry_type}
                    name={`items[${index}][quantity]`}
                    unitName={`items[${index}][unit]`}
                    defaultValue={start}
                    required={false}
                    autoFocus={index === 0}
                    delivery
                    kgPerMaund={item.kg_per_maund}
                    onChange={setMoves}
                />
            </Field>
            <p className="text-sm font-semibold">
                {driver
                    ? t('Stays with :name: :quantity', {
                          name: driver,
                          quantity: qty(Math.max(0, stays)),
                      })
                    : t('Stays in this order: :quantity', {
                          quantity: qty(Math.max(0, stays)),
                      })}
            </p>
        </div>
    );
}

/** A delivery was short: another driver brings what is missing. */
export function SendRestDialog({ order, trips, onClose }: Props) {
    return (
        <FormDialog
            open={order !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Send the rest with another driver')}
            description={title(order)}
            action={order ? OrderController.sendRest.form(order.id) : null}
            submitLabel={t('Send the rest')}
            formKey={order?.id}
        >
            {(errors) =>
                order && (
                    <>
                        <ul className="grid gap-2">
                            {order.split?.rest.map((rest) => (
                                <li
                                    key={rest.item_id}
                                    className="flex items-center gap-2 font-semibold"
                                >
                                    <TypeBadge type={rest.poultry_type} />
                                    {formatDeliveryQty(
                                        rest.poultry_type,
                                        rest.quantity,
                                        order.items.find(
                                            (i) => i.id === rest.item_id,
                                        )?.kg_per_maund,
                                    )}
                                </li>
                            ))}
                        </ul>
                        <p className="text-sm text-muted-foreground">
                            {t(
                                'It becomes a new delivery. The loss stays with the driver who was short, not with the one who brings the rest.',
                            )}
                        </p>
                        <Field
                            label={t('Who brings it?')}
                            htmlFor="rest-trip"
                            error={errors.trip_id}
                        >
                            <TripSelect
                                id="rest-trip"
                                name="trip_id"
                                trips={trips}
                                except={order.trip_id ?? order.trip?.id}
                                nobody
                            />
                        </Field>
                    </>
                )
            }
        </FormDialog>
    );
}
