import { CheckCircle2, TriangleAlert, Warehouse } from 'lucide-react';
import { useState } from 'react';
import { Field, FormDialog, QuantityInput, TypeBadge } from '@/components/app';
import { Checkbox } from '@/components/ui/checkbox';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, POULTRY } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { RouteFormDefinition } from '@/wayfinder';

/** What is still on a vehicle. Negative = more was delivered than loaded. */
export type LeftOver = { poultry_type: PoultryType; quantity: number };

export type TripToEnd = {
    label: string;
    /** Deliveries and pickups that are not finished: the trip cannot end yet. */
    openOrders: number;
    openPickups: number;
    /** Birds another driver still has to take from this vehicle. */
    openTransfers?: number;
    left: LeftOver[];
    /** Who has the vehicle next that day: what is left stays on it for them. */
    handTo?: string | null;
};

/**
 * "End trip", in one step. When something is still in the vehicle, the same
 * pop-up asks how much came off in the warehouse (already filled in) and ends
 * the trip with it. When another driver has the vehicle next, nothing is
 * unloaded: it stays on it for them. What was delivered beyond what was on the
 * vehicle is taken from the warehouse by itself.
 *
 * Work that is not finished stops the trip from ending. The office
 * (`canTakeBack`) can tick "take it back": that work leaves the trip, ready to
 * give to another driver, and the trip ends in the same step.
 */
export function EndTripDialog({
    trip,
    endAction,
    onClose,
    canTakeBack = false,
}: {
    /** null = closed. */
    trip: TripToEnd | null;
    endAction: RouteFormDefinition<'post'> | null;
    onClose: () => void;
    /** The office may end a trip that still has open work, by taking it back. */
    canTakeBack?: boolean;
}) {
    const [takeBack, setTakeBack] = useState(false);
    const openTransfers = trip?.openTransfers ?? 0;
    const unfinishedWork = trip
        ? trip.openOrders + trip.openPickups > 0
        : false;
    const unfinished = unfinishedWork || openTransfers > 0;
    const blocked = unfinished && !takeBack;
    const left = trip?.left.filter((l) => l.quantity >= 0.01) ?? [];
    const short = (trip?.left.filter((l) => l.quantity <= -0.01) ?? []).map(
        (l) => ({ ...l, quantity: -l.quantity }),
    );
    const unloading = !blocked && left.length > 0 && !trip?.handTo;

    const close = () => {
        setTakeBack(false);
        onClose();
    };

    return (
        <FormDialog
            open={trip !== null}
            onOpenChange={(open) => !open && close()}
            title={t('End this trip?')}
            description={trip?.label}
            action={endAction}
            submitLabel={t('End trip')}
            canSubmit={!blocked}
            onSaved={close}
        >
            {(errors) =>
                trip && (
                    <>
                        {unfinished && (
                            <>
                                {openTransfers > 0 && (
                                    <p className="flex items-start gap-2.5 rounded-xl bg-status-warning/15 p-3 text-base font-semibold">
                                        <TriangleAlert
                                            className="mt-0.5 size-5 shrink-0 text-status-warning-text"
                                            aria-hidden="true"
                                        />
                                        {t(
                                            'Another driver still has to take birds from this vehicle.',
                                        )}
                                    </p>
                                )}
                                {unfinishedWork && (
                                    <p className="flex items-start gap-2.5 rounded-xl bg-status-warning/15 p-3 text-base font-semibold">
                                        <TriangleAlert
                                            className="mt-0.5 size-5 shrink-0 text-status-warning-text"
                                            aria-hidden="true"
                                        />
                                        {canTakeBack
                                            ? t(
                                                  'Not finished yet: :orders delivery(s) and :pickups pickup(s).',
                                                  {
                                                      orders: trip.openOrders,
                                                      pickups: trip.openPickups,
                                                  },
                                              )
                                            : t(
                                                  'Not finished yet: :orders delivery(s) and :pickups pickup(s). Finish them first, then end the trip.',
                                                  {
                                                      orders: trip.openOrders,
                                                      pickups: trip.openPickups,
                                                  },
                                              )}
                                    </p>
                                )}
                                {canTakeBack && (
                                    <label
                                        className={cn(
                                            'flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3',
                                            takeBack &&
                                                'border-primary bg-primary/5',
                                        )}
                                    >
                                        <Checkbox
                                            className="mt-0.5 size-5"
                                            checked={takeBack}
                                            onCheckedChange={(on) =>
                                                setTakeBack(on === true)
                                            }
                                        />
                                        <span>
                                            <span className="block text-base font-semibold">
                                                {t(
                                                    'Take them back and end the trip',
                                                )}
                                            </span>
                                            <span className="block text-sm text-muted-foreground">
                                                {t(
                                                    'They go to "Not given to anyone yet". You can give them to another trip.',
                                                )}
                                            </span>
                                        </span>
                                        {takeBack && (
                                            <input
                                                type="hidden"
                                                name="take_back"
                                                value="1"
                                            />
                                        )}
                                    </label>
                                )}
                            </>
                        )}
                        {blocked ? null : (
                            <>
                                {unloading ? (
                                    <>
                                        <p className="flex items-start gap-2.5 rounded-xl bg-brand-orange/10 p-3 text-base font-semibold">
                                            <Warehouse
                                                className="mt-0.5 size-5 shrink-0 text-brand-orange"
                                                aria-hidden="true"
                                            />
                                            {t(
                                                'This is still in the vehicle. It goes back to the warehouse. Change the number only if less came off.',
                                            )}
                                        </p>
                                        {left.map((l, i) => (
                                            <Field
                                                key={l.poultry_type}
                                                label={t(
                                                    'Back in the warehouse',
                                                )}
                                                htmlFor={`unload-${l.poultry_type}`}
                                                error={
                                                    errors[
                                                        `items.${i}.quantity`
                                                    ] ??
                                                    errors[`items.${i}.weight`]
                                                }
                                                hint={t(
                                                    'If it is less, the difference is saved as weight loss.',
                                                )}
                                            >
                                                <p className="flex flex-wrap items-center justify-between gap-3 font-semibold">
                                                    <TypeBadge
                                                        type={l.poultry_type}
                                                    />
                                                    <span className="text-sm">
                                                        {t(
                                                            'In the vehicle: :quantity',
                                                            {
                                                                quantity:
                                                                    formatDeliveryQty(
                                                                        l.poultry_type,
                                                                        l.quantity,
                                                                    ),
                                                            },
                                                        )}
                                                    </span>
                                                </p>
                                                <input
                                                    type="hidden"
                                                    name={`items[${i}][poultry_type]`}
                                                    value={l.poultry_type}
                                                />
                                                <QuantityInput
                                                    id={`unload-${l.poultry_type}`}
                                                    type={l.poultry_type}
                                                    name={`items[${i}][quantity]`}
                                                    unitName={`items[${i}][unit]`}
                                                    weightName={`items[${i}][weight]`}
                                                    defaultValue={l.quantity}
                                                    delivery
                                                />
                                            </Field>
                                        ))}
                                    </>
                                ) : (
                                    <p className="flex items-start gap-2.5 rounded-xl bg-status-good/12 p-3 text-base font-semibold text-status-good-text">
                                        <CheckCircle2
                                            className="mt-0.5 size-5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        {trip.handTo && left.length > 0
                                            ? t(
                                                  'Everything is done. :stock stays in the vehicle for :name. The trip will no longer show in the driver app.',
                                                  {
                                                      stock: stockText(left),
                                                      name: trip.handTo,
                                                  },
                                              )
                                            : t(
                                                  'Everything is done and the vehicle is empty. The trip will no longer show in the driver app.',
                                              )}
                                    </p>
                                )}
                                {short.length > 0 && (
                                    <p className="flex items-start gap-2.5 rounded-xl bg-muted p-3 text-sm font-semibold">
                                        <Warehouse
                                            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                                            aria-hidden="true"
                                        />
                                        {t(
                                            ':stock more was delivered than was on the vehicle. It is taken from the warehouse stock.',
                                            { stock: stockText(short) },
                                        )}
                                    </p>
                                )}
                            </>
                        )}
                    </>
                )
            }
        </FormDialog>
    );
}

/** "8.75 maund (332.5 kg) Broiler, 40 pcs Layer": after the road, so broiler at 38 kg a maund. */
export function stockText(left: LeftOver[]): string {
    return left
        .map(
            (l) =>
                `${formatDeliveryQty(l.poultry_type, l.quantity)} ${POULTRY[l.poultry_type].label}`,
        )
        .join(', ');
}
