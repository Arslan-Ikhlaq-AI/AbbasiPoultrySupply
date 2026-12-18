import { Link } from '@inertiajs/react';
import { AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import { Field, FormDialog } from '@/components/app';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatDayLong } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as driversIndex } from '@/routes/drivers';
import type { FleetDriver, FleetVehicle, Trip } from '@/types/app';

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** null = make a new trip (or add drivers, see vehicleFor) */
    trip: Trip | null;
    /** The delivery date to start with. */
    date: string;
    today: string;
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    /** The trips already made, to see who is busy. */
    trips: Trip[];
    /** Adding drivers to an existing trip: its vehicle and dates are fixed. */
    vehicleFor?: { vehicle: Trip['vehicle']; number: number } | null;
    /** Changing a trip that has work or stock: it stays on its delivery date. */
    dateLocked?: boolean;
};

/**
 * Make a trip: the day it is made, the day it delivers, the vehicle and its
 * driver(s). Or change one driver, the vehicle or the dates of a trip.
 *
 * A driver is on one trip per delivery day. Several drivers take the vehicle
 * one after the other, in the order they were tapped.
 */
export function TripFormDialog(props: Props) {
    const { open, trip, vehicleFor, date } = props;

    // Start fresh every time it opens.
    return (
        <TripForm
            key={`${open}-${trip?.id ?? 'new'}-${vehicleFor?.vehicle.id ?? 0}-${date}`}
            {...props}
        />
    );
}

function TripForm({
    open,
    onOpenChange,
    trip,
    date,
    today,
    drivers,
    vehicles,
    trips,
    vehicleFor = null,
    dateLocked = false,
}: Props) {
    const [delivery, setDelivery] = useState(trip?.date ?? date);
    const [created, setCreated] = useState(
        trip?.created_date ?? (today < date ? today : date),
    );
    // Most trips are made on the day they deliver, or the day before: the
    // created date is filled in by itself and only shown when asked for.
    const [more, setMore] = useState(
        trip !== null && trip !== undefined && trip.created_date !== trip.date,
    );

    const others = trips.filter(
        (row) => row.id !== trip?.id && row.date === delivery,
    );
    const isBusy = (id: number) => others.some((row) => row.driver.id === id);
    /** Who already has a vehicle that day, in turn order. */
    const holders = (id: number) =>
        others
            .filter((row) => row.vehicle.id === id)
            .sort((a, b) => a.shift - b.shift)
            .map((row) => row.driver.name);

    // Keep the current pair in the lists even if it was switched off since.
    const driverChoices =
        trip && !drivers.some((d) => d.id === trip.driver.id)
            ? [trip.driver, ...drivers]
            : drivers;
    const vehicleChoices: FleetVehicle[] =
        trip && !vehicles.some((v) => v.id === trip.vehicle.id)
            ? [trip.vehicle, ...vehicles]
            : vehicles;
    const freeDrivers = driverChoices.filter((d) => !isBusy(d.id));
    const freeVehicles = vehicles.filter((v) => holders(v.id).length === 0);

    const [picked, setPicked] = useState<number[]>(
        trip
            ? [trip.driver.id]
            : freeDrivers.length === 1
              ? [freeDrivers[0].id]
              : [],
    );
    const [vehicleId, setVehicleId] = useState<number | null>(
        trip?.vehicle.id ??
            vehicleFor?.vehicle.id ??
            (freeVehicles.length === 1 ? freeVehicles[0].id : null),
    );

    const chosen = picked.filter((id) => !isBusy(id));
    const sharedWith = vehicleId === null ? [] : holders(vehicleId);
    const joins =
        sharedWith.length > 0 && !vehicleFor && trip?.vehicle.id !== vehicleId;
    const wrongDates = more && created > delivery;

    const pick = (id: number) => {
        if (trip) {
            setPicked([id]);

            return;
        }

        setPicked((ids) =>
            ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
        );

        // Suggest the vehicle the first driver used last, when nobody has it yet.
        const last = drivers.find((d) => d.id === id)?.last_vehicle_id;

        if (
            vehicleId === null &&
            last &&
            freeVehicles.some((v) => v.id === last)
        ) {
            setVehicleId(last);
        }
    };

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={
                trip
                    ? t('Change trip')
                    : vehicleFor
                      ? t('Add driver to Trip :number', {
                            number: vehicleFor.number,
                        })
                      : t('New trip')
            }
            description={
                trip || vehicleFor
                    ? formatDayLong(trip?.date ?? date)
                    : t(
                          'Vendors can be collected from the created date on. Customers get their orders on the delivery date.',
                      )
            }
            action={
                trip
                    ? AssignmentController.update.form(trip.id)
                    : AssignmentController.store.form()
            }
            submitLabel={
                trip ? t('Save') : vehicleFor ? t('Add driver') : t('Make trip')
            }
            canSubmit={chosen.length > 0 && vehicleId !== null && !wrongDates}
        >
            {(errors) => (
                <>
                    {vehicleFor ? (
                        <input type="hidden" name="trip_date" value={date} />
                    ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            {!more && (
                                <input
                                    type="hidden"
                                    name="created_date"
                                    value={
                                        created > delivery ? delivery : created
                                    }
                                />
                            )}
                            <Field
                                className={more ? undefined : 'hidden'}
                                label={t('Created date')}
                                htmlFor="trip-created"
                                error={
                                    errors.created_date ??
                                    (wrongDates
                                        ? t(
                                              'The created date cannot be after the delivery date.',
                                          )
                                        : undefined)
                                }
                            >
                                <Input
                                    id="trip-created"
                                    type="date"
                                    name={more ? 'created_date' : undefined}
                                    required={more}
                                    max={delivery || undefined}
                                    value={created}
                                    onChange={(e) => setCreated(e.target.value)}
                                    className="h-12"
                                />
                            </Field>
                            <Field
                                className={more ? undefined : 'sm:col-span-2'}
                                label={t('Delivery date')}
                                htmlFor="trip-delivery"
                                error={errors.trip_date}
                                hint={
                                    dateLocked
                                        ? t(
                                              'This trip already has work on it, so it stays on this date.',
                                          )
                                        : undefined
                                }
                            >
                                <Input
                                    id="trip-delivery"
                                    type="date"
                                    name="trip_date"
                                    required
                                    readOnly={dateLocked}
                                    value={delivery}
                                    onChange={(e) =>
                                        setDelivery(e.target.value)
                                    }
                                    className={cn(
                                        'h-12',
                                        dateLocked && 'bg-muted',
                                    )}
                                />
                            </Field>
                            {!more && (
                                <button
                                    type="button"
                                    onClick={() => setMore(true)}
                                    className="justify-self-start text-sm font-semibold text-primary underline-offset-4 hover:underline sm:col-span-2"
                                >
                                    {t('Made on another day? Change the created date')}
                                </button>
                            )}
                        </div>
                    )}

                    {freeDrivers.length === 0 && (
                        <div className="flex items-start gap-3 rounded-xl bg-status-warning/15 p-3 text-sm">
                            <AlertTriangle
                                className="mt-0.5 size-5 shrink-0 text-status-warning-text"
                                aria-hidden="true"
                            />
                            <p>
                                <span className="font-semibold">
                                    {t(
                                        'Every driver already has a trip on this day.',
                                    )}
                                </span>{' '}
                                <Link
                                    href={driversIndex()}
                                    className="font-semibold underline underline-offset-2"
                                >
                                    {t('Add more in Configuration')}
                                </Link>
                            </p>
                        </div>
                    )}

                    <Field
                        label={trip ? t('Driver') : t('Driver(s)')}
                        error={
                            errors.driver_id ??
                            errors.driver_ids ??
                            errors['driver_ids.0']
                        }
                        hint={
                            trip
                                ? undefined
                                : t(
                                      'Tap one or more. They take the vehicle in this order, and each sees only their own work.',
                                  )
                        }
                    >
                        {chosen.map((id, i) => (
                            <input
                                key={id}
                                type="hidden"
                                name={trip ? 'driver_id' : `driver_ids[${i}]`}
                                value={id}
                            />
                        ))}
                        <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto p-0.5">
                            {driverChoices.map((d) => {
                                const busy = isBusy(d.id);
                                const place = chosen.indexOf(d.id);

                                return (
                                    <button
                                        key={d.id}
                                        type="button"
                                        aria-pressed={place >= 0}
                                        disabled={busy}
                                        title={
                                            busy
                                                ? t('already has a trip')
                                                : undefined
                                        }
                                        onClick={() => pick(d.id)}
                                        className={cn(
                                            'flex min-h-11 items-center gap-2 rounded-xl border-2 px-3.5 text-base font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-45',
                                            place >= 0
                                                ? 'border-primary bg-primary/[0.07] text-primary'
                                                : 'border-border enabled:hover:bg-muted/60',
                                        )}
                                    >
                                        {place >= 0 && !trip && (
                                            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">
                                                {place + 1}
                                            </span>
                                        )}
                                        {d.name}
                                        {busy && (
                                            <span className="text-xs font-medium">
                                                ({t('already has a trip')})
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {vehicleFor ? (
                        <input
                            type="hidden"
                            name="vehicle_id"
                            value={vehicleFor.vehicle.id}
                        />
                    ) : (
                        <Field label={t('Vehicle')} error={errors.vehicle_id}>
                            <Select
                                name="vehicle_id"
                                value={
                                    vehicleId === null ? '' : String(vehicleId)
                                }
                                onValueChange={(v) => setVehicleId(Number(v))}
                            >
                                <SelectTrigger
                                    className="h-12 w-full text-base"
                                    aria-label={t('Vehicle')}
                                >
                                    <SelectValue
                                        placeholder={t('Choose a vehicle')}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    {vehicleChoices.map((v) => (
                                        <SelectItem
                                            key={v.id}
                                            value={String(v.id)}
                                            className="py-2.5 text-base"
                                        >
                                            {v.plate_number} · {v.name}
                                            {holders(v.id).length > 0 && (
                                                <span className="text-muted-foreground">
                                                    {` (${t('with :names', { names: holders(v.id).join(', ') })})`}
                                                </span>
                                            )}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                    )}

                    {joins && (
                        <div className="flex items-start gap-3 rounded-xl bg-brand-orange/10 p-3 text-sm">
                            <ArrowRightLeft
                                className="mt-0.5 size-5 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            <p>
                                {t(
                                    ':names already has this vehicle on this day. This driver joins that trip and takes the vehicle over after them (shift :shift), with whatever is still on it.',
                                    {
                                        names: sharedWith.join(', '),
                                        shift: sharedWith.length + 1,
                                    },
                                )}
                            </p>
                        </div>
                    )}

                    <Field
                        label={t('Note')}
                        htmlFor="trip-note"
                        error={errors.note}
                        optional
                    >
                        <Input
                            id="trip-note"
                            name="note"
                            maxLength={500}
                            defaultValue={trip?.note ?? ''}
                            placeholder={t(
                                'e.g. Township first, then Model Town',
                            )}
                            className="h-12"
                        />
                    </Field>
                </>
            )}
        </FormDialog>
    );
}
