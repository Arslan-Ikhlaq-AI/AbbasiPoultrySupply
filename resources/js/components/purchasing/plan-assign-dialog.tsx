import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { FormDialog, TypeBadge } from '@/components/app';
import { GiveTo, useGiveTo } from '@/components/fleet/give-to';
import { t } from '@/lib/i18n';
import { formatQty } from '@/lib/poultry';
import type { FleetDriver, FleetVehicle, Pickup, Trip } from '@/types/app';

/**
 * Give pickups of the plan to a driver or a trip in one go. Shows which pickups
 * move, and how much each driver already carries.
 *
 * Give it a new `key` every time it is opened so it starts empty.
 */
export function PlanAssignDialog({
    open,
    onOpenChange,
    planId,
    trips,
    drivers,
    vehicles,
    date,
    today,
    items,
    pickups,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    planId: number;
    /** Going on that day: made on it or before, delivering on it or later. */
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    /** The day of the plan. */
    date: string;
    today: string;
    /** Every pickup of the plan, to count each driver's load. */
    items: Pickup[];
    /** The pickups to give to the driver. */
    pickups: Pickup[];
}) {
    const state = useGiveTo({
        trips,
        drivers,
        date,
        start: pickups.length === 1 ? pickups[0].trip?.id : null,
    });

    const loadOf = (trip: Trip) => {
        const count = items.filter(
            (i) => i.status !== 'cancelled' && i.trip?.id === trip.id,
        ).length;

        return count === 1 ? t('1 pickup') : t(':count pickups', { count });
    };

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Give to driver or trip')}
            description={
                pickups.length === 1
                    ? t('Choose who collects this pickup.')
                    : t('Choose who collects these :count pickups.', {
                          count: pickups.length,
                      })
            }
            action={PurchasePlanController.assignDriver.form(planId)}
            submitLabel={t('Give')}
            canSubmit={state.target.ready && pickups.length > 0}
        >
            {(errors) => (
                <>
                    {pickups.map((p) => (
                        <input
                            key={p.id}
                            type="hidden"
                            name="item_ids[]"
                            value={p.id}
                        />
                    ))}

                    {/* What moves */}
                    <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                        {pickups.map((p) => (
                            <li
                                key={p.id}
                                className="flex items-center gap-1.5 rounded-full border bg-muted/40 py-0.5 ps-0.5 pe-2.5 text-xs font-semibold"
                            >
                                <TypeBadge
                                    type={p.poultry_type}
                                    iconOnly
                                    className="px-1.5 py-1"
                                />
                                <span className="max-w-36 truncate">
                                    {p.vendor.name}
                                </span>
                                <span className="text-muted-foreground tabular-nums">
                                    {formatQty(p.poultry_type, p.quantity)}
                                </span>
                            </li>
                        ))}
                    </ul>

                    <GiveTo
                        state={state}
                        trips={trips}
                        drivers={drivers}
                        vehicles={vehicles}
                        date={date}
                        today={today}
                        errors={errors}
                        note={loadOf}
                    />
                </>
            )}
        </FormDialog>
    );
}
