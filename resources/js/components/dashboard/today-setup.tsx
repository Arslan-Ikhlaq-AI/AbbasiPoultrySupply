import { Form, Link } from "@inertiajs/react";
import {
    AlertTriangle,
    ArrowRight,
    Check,
    History,
    Plus,
    Repeat,
    Save,
    Truck,
    X,
} from "lucide-react";
import { useState } from "react";
import AssignmentController from "@/actions/App/Http/Controllers/AssignmentController";
import SellingRateController from "@/actions/App/Http/Controllers/SellingRateController";
import {
    FormDialog,
    moneyInputClass,
    Pill,
    PostButton,
    RupeePrefix,
} from "@/components/app";
import { Panel, PanelHeader } from "@/components/dashboard/panel";
import InputError from "@/components/input-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { formatDayShort, formatRate, formatTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import { shiftLabel } from "@/lib/trips";
import { KG_PER_MAUND, PER_UNIT_LABEL, POULTRY } from "@/lib/poultry";
import type { PoultryType } from "@/lib/poultry";
import { cn } from "@/lib/utils";
import { index as assignmentsIndex } from "@/routes/assignments";
import { index as driversIndex } from "@/routes/drivers";
import { index as vehiclesIndex } from "@/routes/vehicles";
import type { Trip } from "@/types/app";

export type SetupRate = {
    poultry_type: PoultryType;
    /** The rate in force today: set today, or carried on from an earlier day. */
    rate: number | null;
    /** The day that rate was set. */
    date: string | null;
    set_today: boolean;
    set_by: string | null;
    set_at: string | null;
};

export type Setup = {
    rates: SetupRate[];
    drivers: { id: number; name: string; last_vehicle_id: number | null }[];
    vehicles: { id: number; name: string; plate_number: string }[];
    /** "Same drivers as last time", offered while nobody is chosen for today. */
    repeat: { date: string; drivers: string[] } | null;
};

const asText = (rate: number | null) => (rate === null ? "" : String(rate));

/**
 * The two things to do first every morning: set the rate customers pay
 * today, and choose who drives today.
 */
export function TodaySetup({
    date,
    setup,
    trips,
    canEdit,
    onShowHistory,
}: {
    date: string;
    setup: Setup;
    trips: Trip[];
    canEdit: boolean;
    onShowHistory: () => void;
}) {
    return (
        <div id="today-setup" className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            {/* Re-mount after a save so the boxes show what was stored. */}
            <TodayRates
                key={setup.rates
                    .map((r) => `${r.rate}-${r.set_today}`)
                    .join("|")}
                date={date}
                rates={setup.rates}
                canEdit={canEdit}
                onShowHistory={onShowHistory}
            />
            <TodayDrivers
                date={date}
                setup={setup}
                trips={trips}
                canEdit={canEdit}
            />
        </div>
    );
}

function TodayRates({
    date,
    rates,
    canEdit,
    onShowHistory,
}: {
    date: string;
    rates: SetupRate[];
    canEdit: boolean;
    onShowHistory: () => void;
}) {
    // Start from the rate in force, so pressing Save confirms it for today.
    const [values, setValues] = useState<Record<string, string>>(() =>
        Object.fromEntries(rates.map((r) => [r.poultry_type, asText(r.rate)])),
    );

    const allSet = rates.every((r) => r.set_today);
    const edited = rates.some((r) => values[r.poultry_type] !== asText(r.rate));

    return (
        <Panel className="xl:col-span-3">
            <PanelHeader
                title={t("Today's selling rate")}
                description={t(
                    "The standard price customers pay today. Every order for today uses it.",
                )}
                action={
                    allSet ? (
                        <Pill tone="good" icon={Check}>
                            {t("Set for today")}
                        </Pill>
                    ) : (
                        <Pill tone="warning" icon={AlertTriangle}>
                            {t("Not set for today")}
                        </Pill>
                    )
                }
            />

            <Form
                {...SellingRateController.store.form()}
                options={{ preserveScroll: true }}
                className="flex flex-1 flex-col"
            >
                {({ processing, errors }) => (
                    <>
                        <input type="hidden" name="rate_date" value={date} />

                        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 sm:p-6">
                            {rates.map((rate) => (
                                <RateBox
                                    key={rate.poultry_type}
                                    rate={rate}
                                    value={values[rate.poultry_type]}
                                    onChange={(value) =>
                                        setValues((v) => ({
                                            ...v,
                                            [rate.poultry_type]: value,
                                        }))
                                    }
                                    error={errors[`rates.${rate.poultry_type}`]}
                                    canEdit={canEdit}
                                />
                            ))}
                        </div>

                        <div className="mt-auto flex flex-wrap items-center gap-3 px-4 pb-4 sm:px-6 sm:pb-6">
                            {canEdit && (
                                <Button
                                    type="submit"
                                    disabled={processing || (allSet && !edited)}
                                    className="h-12 rounded-xl px-6 text-base font-bold"
                                >
                                    {processing ? (
                                        <Spinner />
                                    ) : allSet && !edited ? (
                                        <Check />
                                    ) : (
                                        <Save />
                                    )}
                                    {allSet && !edited
                                        ? t("Saved for today")
                                        : t("Save today's rates")}
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                onClick={onShowHistory}
                                className="h-12 rounded-xl px-5 font-semibold"
                            >
                                <History />
                                {t("Rate history")}
                            </Button>
                            <InputError message={errors.rates} />
                        </div>
                    </>
                )}
            </Form>
        </Panel>
    );
}

function RateBox({
    rate,
    value,
    onChange,
    error,
    canEdit,
}: {
    rate: SetupRate;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    canEdit: boolean;
}) {
    const info = POULTRY[rate.poultry_type];
    const Icon = info.icon;
    const id = `today-rate-${rate.poultry_type}`;
    const number = Number(value);
    const changed = value !== asText(rate.rate);

    return (
        <div
            className={cn(
                "grid content-start gap-2 rounded-xl border-2 p-3",
                rate.set_today && !changed
                    ? "border-status-good/30 bg-status-good/[0.05]"
                    : "border-brand-orange/40 bg-brand-orange/[0.04]",
            )}
        >
            <label htmlFor={id} className="flex items-center gap-2.5">
                <span
                    className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg",
                        info.chip,
                    )}
                >
                    <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                    <span className="block leading-tight font-bold">
                        {info.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                        {PER_UNIT_LABEL[info.unit]}
                    </span>
                </span>
            </label>

            <div className="relative">
                <RupeePrefix />
                <Input
                    id={id}
                    name={`rates[${rate.poultry_type}]`}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    readOnly={!canEdit}
                    placeholder="0"
                    aria-invalid={error ? true : undefined}
                    className={cn(moneyInputClass, "bg-background")}
                />
            </div>

            {/* Broiler is bought per maund, so show that too. */}
            {rate.poultry_type === "broiler" && number > 0 && (
                <p className="text-xs font-semibold text-muted-foreground tabular-nums">
                    {t("= :rate per maund", {
                        rate: formatRate(
                            Math.round(number * KG_PER_MAUND * 100) / 100,
                        ),
                    })}
                </p>
            )}

            <RateStatus rate={rate} changed={changed} />
            <InputError message={error} />
        </div>
    );
}

function RateStatus({ rate, changed }: { rate: SetupRate; changed: boolean }) {
    if (changed && rate.rate !== null) {
        return (
            <p className="text-xs font-semibold text-brand-orange">
                {t("Was :rate · not saved yet", {
                    rate: formatRate(rate.rate),
                })}
            </p>
        );
    }

    if (rate.set_today) {
        return (
            <p className="flex items-center gap-1 text-xs font-semibold text-status-good-text">
                <Check className="size-3.5 shrink-0" />
                {rate.set_by && rate.set_at
                    ? t("Set today by :name at :time", {
                          name: rate.set_by,
                          time: formatTime(rate.set_at),
                      })
                    : t("Set today")}
            </p>
        );
    }

    if (rate.date) {
        return (
            <p className="text-xs font-semibold text-status-warning-text">
                {t("Rate from :date. Check it and save.", {
                    date: formatDayShort(rate.date),
                })}
            </p>
        );
    }

    return (
        <p className="text-xs font-semibold text-status-warning-text">
            {t("No rate yet")}
        </p>
    );
}

function TodayDrivers({
    date,
    setup,
    trips,
    canEdit,
}: {
    date: string;
    setup: Setup;
    trips: Trip[];
    canEdit: boolean;
}) {
    const [removing, setRemoving] = useState<Trip | null>(null);

    return (
        <Panel className="xl:col-span-2">
            <PanelHeader
                title={t("Today's drivers")}
                description={t("Who is driving today, and in which vehicle.")}
                action={
                    trips.length > 0 ? (
                        <Pill tone="good" icon={Truck}>
                            {trips.length === 1
                                ? t("1 driver")
                                : t(":count drivers", { count: trips.length })}
                        </Pill>
                    ) : (
                        <Pill tone="warning" icon={AlertTriangle}>
                            {t("No driver yet")}
                        </Pill>
                    )
                }
            />

            <div className="grid gap-3 p-4 sm:p-6">
                {trips.length > 0 && (
                    <ul className="grid gap-2">
                        {trips.map((trip) => (
                            <li
                                key={trip.id}
                                className="flex items-center gap-3 rounded-xl border-2 border-status-good/30 bg-status-good/[0.05] p-2.5 ps-3"
                            >
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-status-good text-sm font-bold text-white">
                                    {trip.driver.name.charAt(0).toUpperCase()}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-bold">
                                        {trip.driver.name}
                                    </span>
                                    <span className="block truncate text-xs text-muted-foreground">
                                        {trip.vehicle.name}
                                        {shiftLabel(trip) &&
                                            ` · ${shiftLabel(trip)}`}
                                    </span>
                                </span>
                                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
                                    {trip.vehicle.plate_number}
                                </span>
                                {canEdit && trip.status === "planned" && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => setRemoving(trip)}
                                        className="size-9 shrink-0 rounded-lg text-muted-foreground hover:text-status-critical-text"
                                        aria-label={t("Remove :name", {
                                            name: trip.driver.name,
                                        })}
                                    >
                                        <X className="size-4" />
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                {canEdit && trips.length === 0 && setup.repeat && (
                    <PostButton
                        action={AssignmentController.repeat.form()}
                        data={{ trip_date: date }}
                        variant="outline"
                        className="h-auto justify-start gap-3 rounded-xl border-2 border-dashed border-brand-orange/50 p-3 text-start whitespace-normal hover:bg-brand-orange/[0.06]"
                    >
                        <Repeat className="size-5 shrink-0 text-brand-orange" />
                        <span className="min-w-0 flex-1">
                            <span className="block font-bold">
                                {t("Same drivers as :date", {
                                    date: formatDayShort(setup.repeat.date),
                                })}
                            </span>
                            <span className="block truncate text-xs font-medium text-muted-foreground">
                                {setup.repeat.drivers.join(", ")}
                            </span>
                        </span>
                    </PostButton>
                )}

                {canEdit && (
                    <AddDriver
                        key={trips.length}
                        date={date}
                        setup={setup}
                        trips={trips}
                    />
                )}

                {!canEdit && trips.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        {t("No driver chosen for today.")}
                    </p>
                )}
            </div>

            {canEdit && trips.length > 0 && (
                <div className="mt-auto px-4 pb-4 sm:px-6 sm:pb-6">
                    <Link
                        href={assignmentsIndex()}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-brand-orange hover:underline"
                    >
                        {t("Give orders and pickups to drivers")}
                        <ArrowRight className="size-4 rtl:rotate-180" />
                    </Link>
                </div>
            )}

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t("Remove :name for today?", {
                    name: removing?.driver.name ?? "",
                })}
                description={t(
                    'Their orders and pickups for today go back to "no driver yet".',
                )}
                action={
                    removing
                        ? AssignmentController.destroy.form(removing.id)
                        : null
                }
                submitLabel={t("Remove")}
                destructive
                formKey={removing?.id}
            />
        </Panel>
    );
}

/** Driver + vehicle + Add. Picking a driver fills in the vehicle they used last. */
function AddDriver({
    date,
    setup,
    trips,
}: {
    date: string;
    setup: Setup;
    trips: Trip[];
}) {
    const busyDrivers = trips.map((trip) => trip.driver.id);
    const drivers = setup.drivers.filter((d) => !busyDrivers.includes(d.id));
    // A vehicle already out can be shared: the new driver takes it over next.
    const holders = (vehicleId: number) =>
        trips
            .filter((trip) => trip.vehicle.id === vehicleId)
            .sort((a, b) => a.shift - b.shift)
            .map((trip) => trip.driver.name);
    const freeVehicles = setup.vehicles.filter(
        (v) => holders(v.id).length === 0,
    );
    const vehicles = [
        ...freeVehicles,
        ...setup.vehicles.filter((v) => holders(v.id).length > 0),
    ];

    const [driverId, setDriverId] = useState("");
    const [vehicleId, setVehicleId] = useState(
        freeVehicles.length === 1 ? String(freeVehicles[0].id) : "",
    );
    const sharedWith = vehicleId ? holders(Number(vehicleId)) : [];

    if (setup.drivers.length === 0 || setup.vehicles.length === 0) {
        return (
            <p className="rounded-xl bg-muted p-3 text-sm">
                {t("No drivers or vehicles yet.")}{" "}
                <Link
                    href={
                        setup.drivers.length === 0
                            ? driversIndex()
                            : vehiclesIndex()
                    }
                    className="font-semibold text-brand-orange underline underline-offset-2"
                >
                    {t("Add them in Configuration")}
                </Link>
            </p>
        );
    }

    if (drivers.length === 0) {
        return (
            <p className="text-xs text-muted-foreground">
                {t("Every driver is already out today.")}
            </p>
        );
    }

    const chooseDriver = (value: string) => {
        setDriverId(value);
        const last = setup.drivers.find(
            (d) => String(d.id) === value,
        )?.last_vehicle_id;

        // Only suggest their usual vehicle when nobody else has it yet.
        if (last && freeVehicles.some((v) => v.id === last)) {
            setVehicleId(String(last));
        }
    };

    return (
        <Form
            {...AssignmentController.store.form()}
            options={{ preserveScroll: true }}
            className="grid gap-2 rounded-xl border-2 border-dashed p-3"
        >
            {({ processing, errors }) => (
                <>
                    <p className="text-xs font-bold text-muted-foreground uppercase">
                        {trips.length === 0
                            ? t("Choose a driver for today")
                            : t("Add another driver")}
                    </p>
                    <input type="hidden" name="trip_date" value={date} />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <Select
                            name="driver_id"
                            value={driverId}
                            onValueChange={chooseDriver}
                        >
                            <SelectTrigger
                                className="h-11 w-full text-base"
                                aria-label={t("Driver")}
                            >
                                <SelectValue placeholder={t("Driver")} />
                            </SelectTrigger>
                            <SelectContent>
                                {drivers.map((d) => (
                                    <SelectItem
                                        key={d.id}
                                        value={String(d.id)}
                                        className="py-2.5 text-base"
                                    >
                                        {d.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Select
                            name="vehicle_id"
                            value={vehicleId}
                            onValueChange={setVehicleId}
                        >
                            <SelectTrigger
                                className="h-11 w-full text-base"
                                aria-label={t("Vehicle")}
                            >
                                <SelectValue placeholder={t("Vehicle")} />
                            </SelectTrigger>
                            <SelectContent>
                                {vehicles.map((v) => (
                                    <SelectItem
                                        key={v.id}
                                        value={String(v.id)}
                                        className="py-2.5 text-base"
                                    >
                                        {v.plate_number} · {v.name}
                                        {holders(v.id).length > 0 && (
                                            <span className="text-muted-foreground">
                                                {` (${t("with :names", {
                                                    names: holders(v.id).join(
                                                        ", ",
                                                    ),
                                                })})`}
                                            </span>
                                        )}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button
                            type="submit"
                            disabled={processing || !driverId || !vehicleId}
                            className="h-11 rounded-xl px-5 font-bold"
                        >
                            {processing ? <Spinner /> : <Plus />}
                            {t("Add")}
                        </Button>
                    </div>
                    {sharedWith.length > 0 && (
                        <p className="text-xs font-medium text-muted-foreground">
                            {t(
                                ":names already has this vehicle on this day. This driver takes it over after them (shift :shift), with whatever is still on it.",
                                {
                                    names: sharedWith.join(", "),
                                    shift: sharedWith.length + 1,
                                },
                            )}
                        </p>
                    )}
                    <InputError
                        message={
                            errors.driver_id ??
                            errors.vehicle_id ??
                            errors.trip_date
                        }
                    />
                </>
            )}
        </Form>
    );
}
