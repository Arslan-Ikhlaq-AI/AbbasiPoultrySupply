import { Link } from "@inertiajs/react";
import {
    CalendarCheck,
    CircleOff,
    Plus,
    Route,
    Truck,
    Weight,
    Wrench,
} from "lucide-react";
import { useState } from "react";
import FleetController from "@/actions/App/Http/Controllers/FleetController";
import { EmptyState, FormDialog, Page, Pill } from "@/components/app";
import { Panel } from "@/components/dashboard/panel";
import {
    ActivePill,
    AddButton,
    ListToolbar,
    matches,
    NoMatches,
    RowActions,
    RowIcon,
    StatStrip,
} from "@/components/fleet/config-list";
import { VehicleFormDialog } from "@/components/fleet/vehicle-form-dialog";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { formatQtyLong } from "@/lib/poultry";
import { cn } from "@/lib/utils";
import { index as assignmentsIndex } from "@/routes/assignments";
import { index as vehiclesIndex } from "@/routes/vehicles";
import type { Vehicle } from "@/types/app";

type VehicleRow = Vehicle & { trips_count: number };

type Filter = "all" | "in_use" | "not_in_use";

export default function Vehicles({ vehicles }: { vehicles: VehicleRow[] }) {
    const [form, setForm] = useState<{
        open: boolean;
        vehicle: Vehicle | null;
    }>({ open: false, vehicle: null });
    const [deleting, setDeleting] = useState<VehicleRow | null>(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<Filter>("all");

    const inUse = vehicles.filter((v) => v.is_active);
    const capacity = inUse.reduce((sum, v) => sum + (v.capacity_kg ?? 0), 0);

    const shown = vehicles.filter(
        (v) =>
            (filter === "in_use"
                ? v.is_active
                : filter === "not_in_use"
                  ? !v.is_active
                  : true) && matches(search, v.name, v.plate_number, v.notes),
    );

    return (
        <Page
            eyebrow={t("Configuration")}
            title={t("Vehicles")}
            description={t(
                "Every truck and van we have, with how much each carries. Pair them with drivers each day on Driver assignments.",
            )}
            actions={
                <>
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card px-4 font-semibold"
                    >
                        <Link href={assignmentsIndex()}>
                            <CalendarCheck />
                            {t("Driver assignments")}
                        </Link>
                    </Button>
                    <AddButton
                        onClick={() => setForm({ open: true, vehicle: null })}
                    >
                        <Plus />
                        {t("Add vehicle")}
                    </AddButton>
                </>
            }
        >
            <StatStrip
                stats={[
                    {
                        label: t("All vehicles"),
                        value: vehicles.length,
                        icon: Truck,
                    },
                    {
                        label: t("In use"),
                        value: inUse.length,
                        icon: Wrench,
                        tone: "good",
                    },
                    {
                        label: t("Not in use"),
                        value: vehicles.length - inUse.length,
                        icon: CircleOff,
                        tone: "warning",
                    },
                    {
                        label: t("Capacity in use"),
                        value: formatQtyLong("broiler", capacity),
                        icon: Weight,
                        tone: "info",
                        hint: t("All vehicles in use together"),
                    },
                ]}
            />

            <Panel>
                {vehicles.length === 0 ? (
                    <EmptyState
                        icon={Truck}
                        title={t("No vehicles yet")}
                        description={t(
                            'Press "Add vehicle" to add your first truck or van.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <>
                        <ListToolbar
                            search={search}
                            onSearch={setSearch}
                            placeholder={t("Search name or number plate")}
                            filter={filter}
                            onFilter={setFilter}
                            filters={[
                                {
                                    value: "all",
                                    label: t("All"),
                                    count: vehicles.length,
                                },
                                {
                                    value: "in_use",
                                    label: t("In use"),
                                    count: inUse.length,
                                },
                                {
                                    value: "not_in_use",
                                    label: t("Not in use"),
                                    count: vehicles.length - inUse.length,
                                },
                            ]}
                        />
                        {shown.length === 0 ? (
                            <NoMatches
                                onClear={() => {
                                    setSearch("");
                                    setFilter("all");
                                }}
                            />
                        ) : (
                            <ul className="divide-y">
                                {shown.map((vehicle) => (
                                    <li
                                        key={vehicle.id}
                                        className={cn(
                                            "flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors hover:bg-muted/30 sm:px-6",
                                            !vehicle.is_active && "bg-muted/30",
                                        )}
                                    >
                                        <RowIcon
                                            icon={Truck}
                                            active={vehicle.is_active}
                                        />
                                        <div
                                            className={cn(
                                                "min-w-0 flex-1 basis-56",
                                                !vehicle.is_active &&
                                                    "opacity-70",
                                            )}
                                        >
                                            <p className="flex flex-wrap items-center gap-2 font-bold">
                                                <span className="rounded-md border-2 border-foreground/15 bg-muted px-2 py-0.5 font-mono text-sm tracking-wider">
                                                    {vehicle.plate_number}
                                                </span>
                                                <span className="truncate">
                                                    {vehicle.name}
                                                </span>
                                            </p>
                                            {vehicle.notes && (
                                                <p className="mt-1.5 text-xs text-muted-foreground italic">
                                                    {vehicle.notes}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <ActivePill
                                                active={vehicle.is_active}
                                                on={t("In use")}
                                                off={t("Not in use")}
                                            />
                                            {vehicle.capacity_kg !== null && (
                                                <Pill icon={Weight}>
                                                    {t(
                                                        "Carries :capacity",
                                                        {
                                                            capacity:
                                                                formatQtyLong(
                                                                    "broiler",
                                                                    vehicle.capacity_kg,
                                                                ),
                                                        },
                                                    )}
                                                </Pill>
                                            )}
                                            <Pill icon={Route}>
                                                {vehicle.trips_count === 1
                                                    ? t("1 trip")
                                                    : t(":count trips", {
                                                          count: formatNumber(
                                                              vehicle.trips_count,
                                                          ),
                                                      })}
                                            </Pill>
                                        </div>
                                        <div className="ms-auto flex items-center gap-2">
                                            <RowActions
                                                name={vehicle.plate_number}
                                                onEdit={() =>
                                                    setForm({
                                                        open: true,
                                                        vehicle,
                                                    })
                                                }
                                                onDelete={() =>
                                                    setDeleting(vehicle)
                                                }
                                            />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </Panel>

            <VehicleFormDialog
                open={form.open}
                onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
                vehicle={form.vehicle}
            />

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t("Delete this vehicle?")}
                description={
                    deleting
                        ? t(
                              ':plate_number (:name) will be removed. A vehicle that has already been out cannot be deleted: untick "In use" instead.',
                              {
                                  plate_number: deleting.plate_number,
                                  name: deleting.name,
                              },
                          )
                        : ""
                }
                action={
                    deleting
                        ? FleetController.destroyVehicle.form(deleting.id)
                        : null
                }
                submitLabel={t("Delete vehicle")}
                destructive
            />
        </Page>
    );
}

Vehicles.layout = {
    breadcrumbs: [
        { title: t("Configuration"), href: vehiclesIndex() },
        { title: t("Vehicles"), href: vehiclesIndex() },
    ],
};
