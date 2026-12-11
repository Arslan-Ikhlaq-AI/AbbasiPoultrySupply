import { Link } from "@inertiajs/react";
import { Plus, Truck, Users } from "lucide-react";
import { useState } from "react";
import AssignmentController from "@/actions/App/Http/Controllers/AssignmentController";
import { DateNav, EmptyState, FormDialog, Page } from "@/components/app";
import { HandoverDialog } from "@/components/fleet/handover-dialog";
import { TripCard } from "@/components/fleet/trip-card";
import type { TripWithTasks } from "@/components/fleet/trip-card";
import { TripFormDialog } from "@/components/fleet/trip-form-dialog";
import { UnassignedPanel } from "@/components/fleet/unassigned-panel";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { neighbours } from "@/lib/trips";
import { index as assignmentsIndex } from "@/routes/assignments";
import { index as driversIndex } from "@/routes/drivers";
import { index as vehiclesIndex } from "@/routes/vehicles";
import type { DateNavProps, Driver, Order, Pickup, Vehicle } from "@/types/app";

type Props = DateNavProps & {
    trips: TripWithTasks[];
    unassignedOrders: Order[];
    unassignedPickups: Pickup[];
    /** Active drivers and vehicles only. */
    drivers: Driver[];
    vehicles: Vehicle[];
};

export default function Assignments({
    trips,
    unassignedOrders,
    unassignedPickups,
    drivers,
    vehicles,
    ...nav
}: Props) {
    const [form, setForm] = useState<{
        open: boolean;
        trip: TripWithTasks | null;
    }>({ open: false, trip: null });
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
            title={t("Today's drivers")}
            description={t(
                "Choose who drives which vehicle on this day, then give each driver their pickups and deliveries. One vehicle can go out with two drivers in turn: add both on it, then hand it over when the first is done.",
            )}
            actions={
                canAdd && (
                    <Button
                        onClick={addTrip}
                        className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                    >
                        <Plus />
                        {t("Add driver for this day")}
                    </Button>
                )
            }
        >
            <DateNav
                {...nav}
                href={(date) => assignmentsIndex.url({ query: { date } })}
                todayLabel={t("Today's drivers")}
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

            {trips.length > 0 ? (
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                    {trips.map((trip) => {
                        const { previous, next } = neighbours(trip, trips);

                        return (
                            <TripCard
                                key={trip.id}
                                trip={trip}
                                previous={previous}
                                next={next}
                                onEdit={() => setForm({ open: true, trip })}
                                onRemove={() => setRemoving(trip)}
                                onHandOver={() => setHandingOver(trip)}
                            />
                        );
                    })}
                </div>
            ) : (
                canAdd && (
                    <EmptyState
                        icon={Truck}
                        title={t("No driver chosen for this day")}
                        description={t(
                            "Pick a driver and the vehicle they will take. Then you can give them work.",
                        )}
                        action={
                            <Button
                                onClick={addTrip}
                                className="h-12 rounded-xl px-5 text-base font-bold"
                            >
                                <Plus />
                                {t("Add driver for this day")}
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
    breadcrumbs: [{ title: t("Today's drivers"), href: assignmentsIndex() }],
};
