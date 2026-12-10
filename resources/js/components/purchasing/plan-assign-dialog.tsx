import { Check, Truck } from 'lucide-react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { FormDialog, TypeBadge } from '@/components/app';
import { t } from '@/lib/i18n';
import { shiftLabel } from '@/lib/trips';
import { formatQty } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Pickup, Trip } from '@/types/app';

/**
 * "Assign driver": give several pickups to one of the day's drivers in one go.
 * Shows which pickups move, and how much each driver already carries.
 *
 * Give it a new `key` every time it is opened so it starts empty.
 */
export function PlanAssignDialog({
    open,
    onOpenChange,
    planId,
    trips,
    items,
    pickups,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    planId: number;
    trips: Trip[];
    /** Every pickup of the plan, to count each driver's load. */
    items: Pickup[];
    /** The pickups to give to the driver. */
    pickups: Pickup[];
}) {
    const [tripId, setTripId] = useState<number | null>(
        trips.length === 1 ? trips[0].id : null,
    );

    const loadOf = (trip: Trip) =>
        items.filter((i) => i.status !== 'cancelled' && i.trip?.id === trip.id)
            .length;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Assign driver')}
            description={
                pickups.length === 1
                    ? t('Choose who collects this pickup.')
                    : t('Choose who collects these :count pickups.', {
                          count: pickups.length,
                      })
            }
            action={PurchasePlanController.assignDriver.form(planId)}
            submitLabel={t('Assign')}
            canSubmit={tripId !== null && pickups.length > 0}
        >
            <input type="hidden" name="trip_id" value={tripId ?? ''} />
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

            {/* Who takes it */}
            <div
                role="radiogroup"
                aria-label={t('Driver')}
                className="grid gap-2"
            >
                {trips.map((trip) => {
                    const selected = trip.id === tripId;
                    const load = loadOf(trip);

                    return (
                        <button
                            key={trip.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setTripId(trip.id)}
                            className={cn(
                                'flex min-h-16 items-center gap-3 rounded-xl border-2 px-4 py-3 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                selected
                                    ? 'border-primary bg-primary/[0.05]'
                                    : 'border-border hover:bg-muted/60',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-full transition-colors',
                                    selected
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
                                )}
                            >
                                {selected ? (
                                    <Check
                                        className="size-5"
                                        strokeWidth={3}
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <Truck
                                        className="size-4.5"
                                        aria-hidden="true"
                                    />
                                )}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate font-bold">
                                    {trip.driver.name}
                                </span>
                                <span className="block truncate text-xs text-muted-foreground tabular-nums">
                                    {trip.vehicle.name} ·{' '}
                                    {trip.vehicle.plate_number}
                                    {shiftLabel(trip) &&
                                        ` · ${shiftLabel(trip)}`}
                                </span>
                            </span>
                            <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
                                {load === 1
                                    ? t('1 pickup')
                                    : t(':count pickups', { count: load })}
                            </span>
                        </button>
                    );
                })}
            </div>
        </FormDialog>
    );
}
