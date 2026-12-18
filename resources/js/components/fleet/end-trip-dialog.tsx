import { CheckCircle2, TriangleAlert, Warehouse } from 'lucide-react';
import { Field, FormDialog, QuantityInput, TypeBadge } from '@/components/app';
import { t } from '@/lib/i18n';
import { formatQtyLong, POULTRY } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import type { RouteFormDefinition } from '@/wayfinder';

/** What is still on a vehicle. Negative = more was delivered than loaded. */
export type LeftOver = { poultry_type: PoultryType; quantity: number };

export type TripToEnd = {
    label: string;
    /** Deliveries and pickups that are not finished: the trip cannot end yet. */
    openOrders: number;
    openPickups: number;
    left: LeftOver[];
    /** Who has the vehicle next that day: what is left stays on it for them. */
    handTo?: string | null;
};

/**
 * "End trip", in two steps: first whatever is left in the vehicle is unloaded
 * in the warehouse, then the trip ends and leaves the driver's app. It stays
 * open after unloading and goes on with the second step by itself. When another
 * driver has the vehicle next, nothing is unloaded: it stays on it for them.
 */
export function EndTripDialog({
    trip,
    unloadAction,
    endAction,
    onClose,
}: {
    /** null = closed. Has to come from the page's props, so it changes after unloading. */
    trip: TripToEnd | null;
    unloadAction: RouteFormDefinition<'post'> | null;
    endAction: RouteFormDefinition<'post'> | null;
    onClose: () => void;
}) {
    const unfinished = trip ? trip.openOrders + trip.openPickups > 0 : false;
    const left = trip?.left.filter((l) => l.quantity >= 0.01) ?? [];
    const unloading = !unfinished && left.length > 0 && !trip?.handTo;

    return (
        <FormDialog
            open={trip !== null}
            onOpenChange={(open) => !open && onClose()}
            title={unloading ? t('Unload the vehicle') : t('End this trip?')}
            description={trip?.label}
            action={unloading ? unloadAction : endAction}
            submitLabel={
                unloading ? t('Unloaded in the warehouse') : t('End trip')
            }
            canSubmit={!unfinished}
            formKey={unloading ? 'unload' : 'end'}
            // After unloading, the same pop-up asks to end the trip.
            onSaved={unloading ? () => undefined : undefined}
        >
            {(errors) =>
                trip &&
                (unfinished ? (
                    <p className="flex items-start gap-2.5 rounded-xl bg-status-warning/15 p-3 text-base font-semibold">
                        <TriangleAlert
                            className="mt-0.5 size-5 shrink-0 text-status-warning-text"
                            aria-hidden="true"
                        />
                        {t(
                            'Not finished yet: :orders delivery(s) and :pickups pickup(s). Finish them first, then end the trip.',
                            {
                                orders: trip.openOrders,
                                pickups: trip.openPickups,
                            },
                        )}
                    </p>
                ) : unloading ? (
                    <>
                        <p className="flex items-start gap-2.5 rounded-xl bg-brand-orange/10 p-3 text-base font-semibold">
                            <Warehouse
                                className="mt-0.5 size-5 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            {t(
                                'There is still stock in the vehicle. Unload it in the warehouse and write how much came off.',
                            )}
                        </p>
                        {left.map((l, i) => (
                            <Field
                                key={l.poultry_type}
                                label={t('Unloaded')}
                                htmlFor={`unload-${l.poultry_type}`}
                                error={errors[`items.${i}.quantity`]}
                                hint={t(
                                    'If it is less, the difference is saved as lost.',
                                )}
                            >
                                <p className="flex flex-wrap items-center justify-between gap-3 font-semibold">
                                    <TypeBadge type={l.poultry_type} />
                                    <span className="text-sm">
                                        {t('In the vehicle: :quantity', {
                                            quantity: formatQtyLong(
                                                l.poultry_type,
                                                l.quantity,
                                            ),
                                        })}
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
                                    defaultValue={l.quantity}
                                />
                            </Field>
                        ))}
                    </>
                ) : trip.handTo && left.length > 0 ? (
                    <p className="flex items-start gap-2.5 rounded-xl bg-status-good/12 p-3 text-base font-semibold text-status-good-text">
                        <CheckCircle2
                            className="mt-0.5 size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {t(
                            'Everything is done. :stock stays in the vehicle for :name. The trip will no longer show in the driver app.',
                            {
                                stock: stockText(left),
                                name: trip.handTo,
                            },
                        )}
                    </p>
                ) : (
                    <p className="flex items-start gap-2.5 rounded-xl bg-status-good/12 p-3 text-base font-semibold text-status-good-text">
                        <CheckCircle2
                            className="mt-0.5 size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {t(
                            'Everything is done and the vehicle is empty. The trip will no longer show in the driver app.',
                        )}
                    </p>
                ))
            }
        </FormDialog>
    );
}

/** "8.75 maund (350 kg) Broiler, 40 pcs Layer" */
export function stockText(left: LeftOver[]): string {
    return left
        .map(
            (l) =>
                `${formatQtyLong(l.poultry_type, l.quantity)} ${POULTRY[l.poultry_type].label}`,
        )
        .join(', ');
}
