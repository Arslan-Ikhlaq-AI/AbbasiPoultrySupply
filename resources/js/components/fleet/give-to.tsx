import { Link } from '@inertiajs/react';
import { Check, Truck, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Field, Segmented } from '@/components/app';
import InputError from '@/components/input-error';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatDayMedium, formatDayShort } from '@/lib/format';
import { t } from '@/lib/i18n';
import { groupTrips, shiftLabel } from '@/lib/trips';
import { cn } from '@/lib/utils';
import { index as driversIndex } from '@/routes/drivers';
import { index as vehiclesIndex } from '@/routes/vehicles';
import type { FleetDriver, FleetVehicle, Trip } from '@/types/app';

export type GiveMode = 'driver' | 'trip';

/** What was chosen: a driver's part of a trip, or a driver without one (and the vehicle for a new trip). */
export type GiveTarget = {
    mode: GiveMode;
    trip: Trip | null;
    driver: FleetDriver | null;
    vehicleId: string;
    ready: boolean;
};

const isOpen = (trip: Trip) => trip.ended_at === null;

/**
 * The trip work for a driver goes on: the one delivering that day, or else the
 * first one going on that day (vendor pickups only). Ended trips count too:
 * nothing can be added to those.
 */
const tripOf = (driverId: number, trips: Trip[], date: string) => {
    const theirs = trips.filter((trip) => trip.driver.id === driverId);

    return (
        theirs.find((trip) => trip.date === date) ??
        [...theirs]
            .filter(isOpen)
            .sort((a, b) => a.date.localeCompare(b.date))[0] ??
        null
    );
};

/** State for <GiveTo>. `start` = the trip the work is on already. */
export function useGiveTo({
    trips,
    drivers,
    date,
    start = null,
}: {
    trips: Trip[];
    drivers: FleetDriver[];
    date: string;
    start?: number | null;
}) {
    const open = trips.filter(isOpen);
    const only = open.length === 1 ? open[0] : undefined;
    const first = open.find((trip) => trip.id === start) ?? only;

    const [mode, setMode] = useState<GiveMode>('driver');
    const [driverId, setDriverId] = useState<number | null>(
        first?.driver.id ?? null,
    );
    const [tripId, setTripId] = useState<number | null>(first?.id ?? null);
    const [vehicleId, setVehicleId] = useState('');

    const driver = drivers.find((d) => d.id === driverId) ?? null;
    const trip =
        mode === 'trip'
            ? (open.find((row) => row.id === tripId) ?? null)
            : driver
              ? tripOf(driver.id, trips, date)
              : null;
    const ready =
        trip !== null
            ? isOpen(trip)
            : mode === 'driver' && driver !== null && vehicleId !== '';

    return {
        target: { mode, trip, driver, vehicleId, ready } satisfies GiveTarget,
        setMode,
        setTripId,
        setVehicleId,
        chooseDriver: (id: number) => {
            setDriverId(id);
            setVehicleId('');
        },
    };
}

/**
 * Who gets the work: a driver, or a trip. A driver who has a trip that day gets
 * it on that trip; for one who has none, a trip is made here and now.
 *
 * Goes inside a <FormDialog>: it submits trip_id, or driver_id with the vehicle
 * and created date of the new trip.
 */
export function GiveTo({
    state,
    trips,
    drivers,
    vehicles,
    date,
    today,
    errors,
    note,
}: {
    state: ReturnType<typeof useGiveTo>;
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    /** The day of the work. */
    date: string;
    today: string;
    errors: Record<string, string>;
    /** Extra text on the right of each trip, e.g. "3 pickups". */
    note?: (trip: Trip) => string;
}) {
    const { target, setMode, setTripId, setVehicleId, chooseDriver } = state;
    const { mode, trip, driver } = target;
    const groups = groupTrips(trips.filter(isOpen));
    const severalDays = groups.some((group) => group[0].date !== date);
    const newTripFor = mode === 'driver' && trip === null ? driver : null;

    return (
        <div className="grid gap-4">
            {mode === 'driver' && trip === null && driver ? (
                <input type="hidden" name="driver_id" value={driver.id} />
            ) : (
                <input type="hidden" name="trip_id" value={trip?.id ?? ''} />
            )}

            <Segmented
                label={t('Give it to')}
                value={mode}
                onChange={setMode}
                options={[
                    {
                        value: 'driver',
                        label: t('To a driver'),
                        icon: UserRound,
                    },
                    { value: 'trip', label: t('To a trip'), icon: Truck },
                ]}
                className="h-12 [&>button]:flex-1 [&>button]:justify-center [&>button]:text-base"
            />

            {mode === 'driver' ? (
                <Choices label={t('Driver')}>
                    {drivers.map((d) => {
                        const theirs = tripOf(d.id, trips, date);

                        return (
                            <Choice
                                key={d.id}
                                icon={UserRound}
                                selected={driver?.id === d.id}
                                disabled={theirs !== null && !isOpen(theirs)}
                                onClick={() => chooseDriver(d.id)}
                                title={d.name}
                                subtitle={
                                    theirs === null
                                        ? t('No trip for this day yet')
                                        : !isOpen(theirs)
                                          ? t('The trip has ended')
                                          : tripLine(theirs, date)
                                }
                                muted={theirs === null}
                                note={theirs && note ? note(theirs) : undefined}
                            />
                        );
                    })}
                    {drivers.length === 0 && (
                        <Missing
                            text={t('No drivers yet.')}
                            href={driversIndex.url()}
                        />
                    )}
                </Choices>
            ) : groups.length === 0 ? (
                <p className="rounded-xl bg-muted p-4 text-sm font-medium text-muted-foreground">
                    {t(
                        'There is no trip for this day yet. Choose a driver and a trip is made for them.',
                    )}
                </p>
            ) : (
                <Choices label={t('Trip')}>
                    {groups.map((group) => (
                        <div
                            key={`${group[0].date}-${group[0].vehicle.id}`}
                            className="grid gap-2 rounded-2xl border bg-muted/30 p-2.5"
                        >
                            <p className="flex flex-wrap items-center gap-2 px-1 text-sm font-bold">
                                <Truck
                                    className="size-4 text-brand-orange"
                                    aria-hidden="true"
                                />
                                {t('Trip :number', {
                                    number: group[0].trip_number ?? 1,
                                })}
                                <span className="rounded-md border bg-card px-2 py-0.5 text-xs tabular-nums">
                                    {group[0].vehicle.plate_number}
                                </span>
                                {severalDays && (
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        {t('Delivers :date', {
                                            date: formatDayShort(group[0].date),
                                        })}
                                    </span>
                                )}
                                {group.length > 1 && (
                                    <span className="text-xs font-medium text-muted-foreground">
                                        {t('Which driver on it?')}
                                    </span>
                                )}
                            </p>
                            {group.map((row) => (
                                <Choice
                                    key={row.id}
                                    icon={UserRound}
                                    selected={trip?.id === row.id}
                                    onClick={() => setTripId(row.id)}
                                    title={row.driver.name}
                                    subtitle={[
                                        row.vehicle.name,
                                        shiftLabel(row),
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    note={note?.(row)}
                                />
                            ))}
                        </div>
                    ))}
                </Choices>
            )}

            {/* The chosen driver has no trip: make one for them */}
            {newTripFor && (
                <div className="grid gap-4 rounded-2xl border-2 border-brand-orange/40 bg-brand-orange/[0.05] p-4">
                    <div>
                        <p className="font-bold">
                            {t('Make a trip for :name', {
                                name: newTripFor.name,
                            })}
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {t(
                                ':name has no trip for this day. Choose a vehicle and the trip is made with this work on it.',
                                { name: newTripFor.name },
                            )}
                        </p>
                    </div>
                    {vehicles.length === 0 ? (
                        <Missing
                            text={t('No vehicles yet.')}
                            href={vehiclesIndex.url()}
                        />
                    ) : (
                        <Field label={t('Vehicle')} error={errors.vehicle_id}>
                            <Select
                                name="vehicle_id"
                                value={target.vehicleId}
                                onValueChange={setVehicleId}
                            >
                                <SelectTrigger
                                    className="h-12 w-full bg-card text-base"
                                    aria-label={t('Vehicle')}
                                >
                                    <SelectValue
                                        placeholder={t('Choose a vehicle')}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    {vehicles.map((v) => {
                                        const names = trips
                                            .filter(
                                                (row) =>
                                                    row.date === date &&
                                                    row.vehicle.id === v.id,
                                            )
                                            .map((row) => row.driver.name);

                                        return (
                                            <SelectItem
                                                key={v.id}
                                                value={String(v.id)}
                                                className="py-2.5 text-base"
                                            >
                                                {v.plate_number} · {v.name}
                                                {names.length > 0 &&
                                                    ` (${t('with :names', { names: names.join(', ') })})`}
                                            </SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>
                        </Field>
                    )}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field
                            label={t('Created date')}
                            htmlFor="give-created"
                            error={errors.created_date}
                        >
                            <Input
                                id="give-created"
                                type="date"
                                name="created_date"
                                required
                                max={date}
                                defaultValue={today < date ? today : date}
                                className="h-12 bg-card"
                            />
                        </Field>
                        <Field label={t('Delivery date')}>
                            <p className="flex h-12 items-center rounded-md border bg-muted px-3 font-semibold">
                                {formatDayMedium(date)}
                            </p>
                        </Field>
                    </div>
                </div>
            )}

            <InputError message={errors.trip_id ?? errors.driver_id} />
        </div>
    );
}

/** "Trip 1 · LEA-1234 · Delivers 18 Dec" */
function tripLine(trip: Trip, date: string) {
    return [
        trip.trip_number
            ? t('Trip :number', { number: trip.trip_number })
            : null,
        trip.vehicle.plate_number,
        trip.date !== date
            ? t('Delivers :date', { date: formatDayShort(trip.date) })
            : null,
    ]
        .filter(Boolean)
        .join(' · ');
}

function Choices({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    return (
        <div
            role="radiogroup"
            aria-label={label}
            className="grid max-h-[38svh] gap-2 overflow-y-auto p-0.5"
        >
            {children}
        </div>
    );
}

function Choice({
    icon: Icon,
    title,
    subtitle,
    note,
    selected,
    disabled = false,
    muted = false,
    onClick,
}: {
    icon: typeof Truck;
    title: string;
    subtitle: string;
    note?: string;
    selected: boolean;
    disabled?: boolean;
    /** The driver has no trip yet. */
    muted?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                'flex min-h-15 items-center gap-3 rounded-xl border-2 bg-card px-3 py-2.5 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50',
                selected
                    ? 'border-primary bg-primary/[0.05]'
                    : 'border-border enabled:hover:bg-muted/60',
            )}
        >
            <span
                className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-full',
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
                    <Icon className="size-4.5" aria-hidden="true" />
                )}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{title}</span>
                <span
                    className={cn(
                        'block truncate text-xs tabular-nums',
                        muted
                            ? 'font-semibold text-status-warning-text'
                            : 'text-muted-foreground',
                    )}
                >
                    {subtitle}
                </span>
            </span>
            {note && (
                <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
                    {note}
                </span>
            )}
        </button>
    );
}

function Missing({ text, href }: { text: string; href: string }) {
    return (
        <p className="rounded-xl bg-muted p-3 text-sm">
            {text}{' '}
            <Link
                href={href}
                className="font-semibold text-brand-orange underline underline-offset-2"
            >
                {t('Add them in Configuration')}
            </Link>
        </p>
    );
}
