import { Link } from "@inertiajs/react";
import { AlertTriangle, ArrowRightLeft } from "lucide-react";
import { useEffect, useState } from "react";
import AssignmentController from "@/actions/App/Http/Controllers/AssignmentController";
import { Field, FormDialog } from "@/components/app";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { formatDayLong } from "@/lib/format";
import { t } from "@/lib/i18n";
import { index as driversIndex } from "@/routes/drivers";
import type { Driver, Trip, Vehicle } from "@/types/app";

type Choice = { id: number; label: string; busy: boolean; note?: string };

/**
 * Pair a driver with a vehicle for one day (or change the pair).
 * A driver has one vehicle per day, so drivers already out cannot be picked
 * again. A vehicle can be shared: a driver given a vehicle that is already out
 * takes it over after the driver(s) who have it (the next shift).
 */
export function TripFormDialog({
    open,
    onOpenChange,
    trip,
    date,
    drivers,
    vehicles,
    trips,
    vehicleFor = null,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** null = add a new driver for the day */
    trip: Trip | null;
    date: string;
    drivers: Driver[];
    vehicles: Vehicle[];
    /** Every pair already made for this day. */
    trips: Trip[];
    /** Adding a driver to an existing trip: its vehicle is fixed. */
    vehicleFor?: { vehicle: Trip["vehicle"]; number: number } | null;
}) {
    const others = trips.filter((t) => t.id !== trip?.id);
    const busyDrivers = others.map((t) => t.driver.id);
    // Who already has each vehicle on this day, in turn order.
    const holders = (vehicleId: number) =>
        others
            .filter((o) => o.vehicle.id === vehicleId)
            .sort((a, b) => a.shift - b.shift)
            .map((o) => o.driver.name);

    // Keep the current pair in the lists even if it was switched off since.
    const driverChoices: Choice[] = [
        ...(trip && !drivers.some((d) => d.id === trip.driver.id)
            ? [{ id: trip.driver.id, label: trip.driver.name, busy: false }]
            : []),
        ...drivers.map((d) => ({
            id: d.id,
            label: d.name,
            busy: busyDrivers.includes(d.id),
        })),
    ];
    const vehicleChoices: Choice[] = [
        ...(trip && !vehicles.some((v) => v.id === trip.vehicle.id)
            ? [
                  {
                      id: trip.vehicle.id,
                      label: `${trip.vehicle.plate_number} · ${trip.vehicle.name}`,
                      busy: false,
                  },
              ]
            : []),
        ...vehicles.map((v) => {
            const names = holders(v.id);

            return {
                id: v.id,
                label: `${v.plate_number} · ${v.name}`,
                busy: false,
                note:
                    names.length > 0
                        ? t("with :names", { names: names.join(", ") })
                        : undefined,
            };
        }),
    ];

    const freeDrivers = driverChoices.filter((c) => !c.busy);
    const freeVehicles = vehicleChoices.filter(
        (c) => holders(c.id).length === 0,
    );
    const blocked =
        freeDrivers.length === 0
            ? t("Every driver already has a vehicle on this day.")
            : null;

    const defaultDriver =
        trip?.driver.id ??
        (freeDrivers.length === 1 ? freeDrivers[0].id : undefined);
    const defaultVehicle =
        trip?.vehicle.id ??
        vehicleFor?.vehicle.id ??
        (freeVehicles.length === 1 ? freeVehicles[0].id : undefined);

    // Picking a vehicle someone already has: say this driver takes it over after them.
    const [vehicleId, setVehicleId] = useState(defaultVehicle);
    useEffect(() => {
        if (open) {
            setVehicleId(defaultVehicle);
        }
        // Reset each time the dialog opens; defaultVehicle is derived from props.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, trip?.id, vehicleFor?.vehicle.id]);
    const sharedWith = vehicleId === undefined ? [] : holders(vehicleId);
    const sharingNow =
        sharedWith.length > 0 && !(trip && trip.vehicle.id === vehicleId);

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={
                trip
                    ? t("Change driver or vehicle")
                    : vehicleFor
                      ? t("Add driver to Trip :number", {
                            number: vehicleFor.number,
                        })
                      : t("New trip")
            }
            description={formatDayLong(date)}
            action={
                trip
                    ? AssignmentController.update.form(trip.id)
                    : AssignmentController.store.form()
            }
            submitLabel={
                trip
                    ? t("Save")
                    : vehicleFor
                      ? t("Add driver")
                      : t("Start trip")
            }
            canSubmit={blocked === null}
            formKey={trip?.id ?? `new-${vehicleFor?.vehicle.id ?? 0}`}
        >
            {(errors) => (
                <>
                    {!trip && (
                        <input type="hidden" name="trip_date" value={date} />
                    )}

                    {blocked && (
                        <div className="flex items-start gap-3 rounded-xl bg-status-warning/15 p-3 text-sm">
                            <AlertTriangle
                                className="mt-0.5 size-5 shrink-0 text-status-warning-text"
                                aria-hidden="true"
                            />
                            <p>
                                <span className="font-semibold">{blocked}</span>{" "}
                                <Link
                                    href={driversIndex()}
                                    className="font-semibold underline underline-offset-2"
                                >
                                    {t("Add more in Configuration")}
                                </Link>
                            </p>
                        </div>
                    )}

                    <Field
                        label={t("Driver")}
                        error={errors.driver_id ?? errors.trip_date}
                    >
                        <ChoiceSelect
                            name="driver_id"
                            placeholder={t("Choose a driver")}
                            choices={driverChoices}
                            defaultValue={defaultDriver}
                            busyLabel={t("already has a vehicle")}
                        />
                    </Field>

                    {vehicleFor ? (
                        <input
                            type="hidden"
                            name="vehicle_id"
                            value={vehicleFor.vehicle.id}
                        />
                    ) : (
                        <Field label={t("Vehicle")} error={errors.vehicle_id}>
                            <ChoiceSelect
                                name="vehicle_id"
                                placeholder={t("Choose a vehicle")}
                                choices={vehicleChoices}
                                defaultValue={defaultVehicle}
                                busyLabel={t("already out")}
                                onChange={(id) => setVehicleId(id)}
                            />
                        </Field>
                    )}

                    {sharingNow && (
                        <div className="flex items-start gap-3 rounded-xl bg-brand-orange/10 p-3 text-sm">
                            <ArrowRightLeft
                                className="mt-0.5 size-5 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            <p>
                                {t(
                                    ":names already has this vehicle on this day. This driver takes it over after them (shift :shift), with whatever is still on it.",
                                    {
                                        names: sharedWith.join(", "),
                                        shift: sharedWith.length + 1,
                                    },
                                )}
                            </p>
                        </div>
                    )}

                    <Field
                        label={t("Note")}
                        htmlFor="trip-note"
                        error={errors.note}
                        optional
                    >
                        <Input
                            id="trip-note"
                            name="note"
                            maxLength={500}
                            defaultValue={trip?.note ?? ""}
                            placeholder={t(
                                "e.g. Township first, then Model Town",
                            )}
                            className="h-12"
                        />
                    </Field>
                </>
            )}
        </FormDialog>
    );
}

function ChoiceSelect({
    name,
    placeholder,
    choices,
    defaultValue,
    busyLabel,
    onChange,
}: {
    name: string;
    placeholder: string;
    choices: Choice[];
    defaultValue: number | undefined;
    busyLabel: string;
    onChange?: (id: number) => void;
}) {
    return (
        <Select
            name={name}
            required
            defaultValue={
                defaultValue === undefined ? undefined : String(defaultValue)
            }
            onValueChange={(value) => onChange?.(Number(value))}
        >
            <SelectTrigger className="h-12 w-full text-base">
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
                {choices.map((choice) => (
                    <SelectItem
                        key={choice.id}
                        value={String(choice.id)}
                        disabled={choice.busy}
                        className="py-2.5 text-base"
                    >
                        {choice.label}
                        {choice.busy && ` (${busyLabel})`}
                        {choice.note && (
                            <span className="text-muted-foreground">
                                {` (${choice.note})`}
                            </span>
                        )}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
