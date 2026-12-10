import { ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import { FormDialog } from '@/components/app';
import { Checkbox } from '@/components/ui/checkbox';
import { t } from '@/lib/i18n';
import type { Order, Pickup, Trip } from '@/types/app';

const OPEN = ['needs_confirmation', 'pending', 'collected', 'in_transit'];

/**
 * The vehicle changes driver part-way through the day. What is still on it
 * becomes the next driver's stock and, if ticked, the first driver's
 * unfinished deliveries and pickups go to the next driver as well.
 */
export function HandoverDialog({
    trip,
    next,
    onClose,
}: {
    /** The driver giving the vehicle up, with their work. null = closed. */
    trip: (Trip & { orders: Order[]; pickups: Pickup[] }) | null;
    /** The driver taking it over. */
    next: Trip | null;
    onClose: () => void;
}) {
    const [moveWork, setMoveWork] = useState(true);

    const openOrders = trip
        ? trip.orders.filter((o) => OPEN.includes(o.status)).length
        : 0;
    const openPickups = trip
        ? trip.pickups.filter((p) => p.status === 'pending').length
        : 0;
    const hasWork = openOrders + openPickups > 0;

    return (
        <FormDialog
            open={trip !== null && next !== null}
            onOpenChange={(open) => {
                if (!open) {
                    onClose();
                    setMoveWork(true);
                }
            }}
            title={t('Hand the vehicle to the next driver')}
            description={
                trip && next
                    ? t(':from → :to · :plate_number', {
                          from: trip.driver.name,
                          to: next.driver.name,
                          plate_number: trip.vehicle.plate_number,
                      })
                    : ''
            }
            action={trip ? AssignmentController.handover.form(trip.id) : null}
            submitLabel={t('Hand over')}
            formKey={trip?.id}
        >
            {trip && next && (
                <>
                    <div className="flex items-start gap-3 rounded-xl bg-brand-orange/10 p-3 text-sm">
                        <ArrowRightLeft
                            className="mt-0.5 size-5 shrink-0 text-brand-orange"
                            aria-hidden="true"
                        />
                        <p>
                            {t(
                                "Whatever is still on the vehicle becomes :to's stock. :from's day is marked as done.",
                                {
                                    from: trip.driver.name,
                                    to: next.driver.name,
                                },
                            )}
                        </p>
                    </div>

                    <input
                        type="hidden"
                        name="move_open_work"
                        value={moveWork && hasWork ? '1' : '0'}
                    />
                    {hasWork ? (
                        <label
                            htmlFor="handover-move-work"
                            className="flex cursor-pointer items-start gap-3 rounded-xl border bg-muted/40 p-3"
                        >
                            <Checkbox
                                id="handover-move-work"
                                checked={moveWork}
                                onCheckedChange={(checked) =>
                                    setMoveWork(checked === true)
                                }
                                className="mt-0.5 size-5"
                            />
                            <span className="grid gap-0.5">
                                <span className="text-sm font-semibold">
                                    {t("Give :from's unfinished work to :to", {
                                        from: trip.driver.name,
                                        to: next.driver.name,
                                    })}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                    {t(
                                        ":orders delivery(s) and :pickups pickup(s) not done yet. Ones already on the phone show on the next driver's phone straight away.",
                                        {
                                            orders: openOrders,
                                            pickups: openPickups,
                                        },
                                    )}
                                </span>
                            </span>
                        </label>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {t(':name has no deliveries or pickups left.', {
                                name: trip.driver.name,
                            })}
                        </p>
                    )}
                </>
            )}
        </FormDialog>
    );
}
