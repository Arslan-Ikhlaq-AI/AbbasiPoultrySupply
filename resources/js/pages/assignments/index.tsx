import { Link } from "@inertiajs/react";
import { Plus, Truck, Users } from "lucide-react";
import { useState } from "react";
import AssignmentController from "@/actions/App/Http/Controllers/AssignmentController";
import { DateNav, EmptyState, FormDialog, Page } from "@/components/app";
import { HandoverDialog } from "@/components/fleet/handover-dialog";
import { TripCard } from "@/components/fleet/trip-card";
import type { TripWithTasks } from "@/components/fleet/trip-card";
import { TripFormDialog } from "@/components/fleet/trip-form-dialog";
import { TripGroup } from "@/components/fleet/trip-group";
import type { TripDriver, WarehouseStock } from "@/components/fleet/trip-group";
import { UnassignedPanel } from "@/components/fleet/unassigned-panel";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { neighbours } from "@/lib/trips";
import { index as assignmentsIndex } from "@/routes/assignments";
import { trips as tripsIndex } from "@/routes/settlements";
import { index as driversIndex } from "@/routes/drivers";
import { index as vehiclesIndex } from "@/routes/vehicles";
import type { DateNavProps, Driver, Order, Pickup, Vehicle } from "@/types/app";

type Props = DateNavProps & {
    trips: TripDriver[];
    /** What the warehouse has now, per poultry type. */
    warehouse: WarehouseStock;
    unassignedOrders: Order[];
    unassignedPickups: Pickup[];
    /** Active drivers and vehicles only. */
    drivers: Driver[];
    vehicles: Vehicle[];
};

export default function Assignments({
    trips,
    warehouse,
    unassignedOrders,
    unassignedPickups,
    drivers,
    vehicles,
    ...nav
}: Props) {
    const [form, setForm] = useState<{
        open: boolean;
        trip: TripWithTasks | null;
        /** Adding a driver to this trip (its first driver). */
        joining?: TripDriver | null;
    }>({ open: false, trip: null });
    // One trip = one vehicle for the day with all its drivers, in shift order.
    const groups = Object.values(
        trips.reduce<Record<number, TripDriver[]>>((all, trip) => {
            (all[trip.trip_number] ??= []).push(trip);

            return all;
        }, {}),
    )
        .map((group) =>
            [...group].sort((a, b) => a.shift - b.shift || a.id - b.id),
        )
        .sort((a, b) => a[0].trip_number - b[0].trip_number);
    const [removing, setRemoving] = useState<TripWithTasks | null>(null);
    const [handingOver, setHandingOver] = useState<TripWithTasks | null>(null);

    // Nothing can be paired until there is at least one of each.
    const canAdd = drivers.length > 0 && vehicles.length > 0;
    const hasUnassigned =
        unassignedOrders.length > 0 || unassignedPickups.length > 0;
    const addTrip = () => setForm({ open: true, trip: null });

    return (
        <Page
            eyebrow={t("Deliver")}
            title={t("Trips")}
            description={t(
                "Each trip is one vehicle. Add the drivers who take it out (one, two or three), load birds from the warehouse if needed, and give each driver their pickups and deliveries. The driver app works as before: every driver sees only their own work.",
            )}
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button
                        asChild
                        variant="outline"
                        className="h-12 rounded-xl px-4 font-semibold"
                    >
                        <Link
                            href={tripsIndex.url({
                                query: { from: nav.date, to: nav.date },
                            })}
                        >
                            {t("Trip report")}
                        </Link>
                    </Button>
                    {canAdd && (
                        <Button
                            onClick={addTrip}
                            className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                        >
                            <Plus />
                            {t("New trip")}
                        </Button>
                    )}
                </div>
            }
        >
            <DateNav
                {...nav}
                href={(date) => assignmentsIndex.url({ query: { date } })}
                todayLabel={t("Today's trips")}
            />

            {hasUnassigned && (
                <UnassignedPanel
                    orders={unassignedOrders}
                    pickups={unassignedPickups}
                    trips={trips}
                    onAddTrip={canAdd ? addTrip : undefined}
                />
            )}

            {!canAdd && (
                <EmptyState
                    icon={Users}
                    title={
                        drivers.length === 0 && vehicles.length === 0
                            ? t("No drivers or vehicles yet")
                            : drivers.length === 0
                              ? t("No drivers yet")
                              : t("No vehicles yet")
                    }
                    description={t(
                        "First add your drivers and your vehicles. Then come back here to choose who drives what.",
                    )}
                    action={
                        <Button
                            asChild
                            className="h-12 rounded-xl px-5 text-base font-bold"
                        >
                            <Link
                                href={
                                    drivers.length === 0
                                        ? driversIndex()
                                        : vehiclesIndex()
                                }
                            >
                                <Plus />
                                {drivers.length === 0
                                    ? t("Add drivers")
                                    : t("Add vehicles")}
                            </Link>
                        </Button>
                    }
                    className="bg-card"
                />
            )}

            {groups.length > 0 ? (
                <div className="grid gap-5">
                    {groups.map((group) => (
                        <TripGroup
                            key={group[0].trip_number}
                            drivers={group}
                            warehouse={warehouse}
                            onAddDriver={() =>
                                setForm({
                                    open: true,
                                    trip: null,
                                    joining: group[0],
                                })
                            }
                        >
                            {group.map((trip) => {
                                const { previous, next } = neighbours(
                                    trip,
                                    trips,
                                );

                                return (
                                    <TripCard
                                        key={trip.id}
                                        trip={trip}
                                        previous={previous}
                                        next={next}
                                        onEdit={() =>
                                            setForm({ open: true, trip })
                                        }
                                        onRemove={() => setRemoving(trip)}
                                        onHandOver={() => setHandingOver(trip)}
                                    />
                                );
                            })}
                        </TripGroup>
                    ))}
                </div>
            ) : (
                canAdd && (
                    <EmptyState
                        icon={Truck}
                        title={t("No trips for this day yet")}
                        description={t(
                            "Start a trip: pick a vehicle and its first driver. Then you can add more drivers and give them work.",
                        )}
                        action={
                            <Button
                                onClick={addTrip}
                                className="h-12 rounded-xl px-5 text-base font-bold"
                            >
                                <Plus />
                                {t("New trip")}
                            </Button>
                        }
                        className="bg-card"
                    />
                )
            )}

            <TripFormDialog
                open={form.open}
                onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
                trip={form.trip}
                date={nav.date}
                drivers={drivers}
                vehicles={vehicles}
                trips={trips}
                vehicleFor={
                    form.joining
                        ? {
                              vehicle: form.joining.vehicle,
                              number: form.joining.trip_number,
                          }
                        : null
                }
            />

            <HandoverDialog
                trip={handingOver}
                next={handingOver ? neighbours(handingOver, trips).next : null}
                onClose={() => setHandingOver(null)}
            />

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t("Remove this driver from the day?")}
                description={
                    removing
                        ? t(
                              ':label. Their pickups and deliveries go back to "Not given to anyone yet".',
                              { label: removing.label },
                          )
                        : ""
                }
                action={
                    removing
                        ? AssignmentController.destroy.form(removing.id)
                        : null
                }
                submitLabel={t("Remove driver")}
                destructive
            />
        </Page>
    );
}

Assignments.layout = {
    breadcrumbs: [{ title: t("Trips & drivers"), href: assignmentsIndex() }],
};
