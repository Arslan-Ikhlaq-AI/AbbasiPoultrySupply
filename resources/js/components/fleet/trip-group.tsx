import {
    ArrowRight,
    PackagePlus,
    Truck,
    Undo2,
    UserPlus,
    Warehouse,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import {
    Field,
    FormDialog,
    Pill,
    PostButton,
    QuantityInput,
    TypeBadge,
    TypePicker,
} from '@/components/app';
import { TripDates } from '@/components/fleet/trip-dates';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { formatQty, formatQtyLong, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import type { TripWithTasks } from './trip-card';

/** Birds taken from the warehouse onto a driver's vehicle. */
export type WarehouseLoad = {
    id: number;
    poultry_type: PoultryType;
    quantity: number;
    note: string | null;
};

export type TripDriver = TripWithTasks & {
    trip_number: number;
    loads: WarehouseLoad[];
};

/** What the warehouse has now, per poultry type. */
export type WarehouseStock = Partial<Record<PoultryType, number>>;

const isDelivered = (status: string) =>
    status === 'delivered' || status === 'partially_delivered';

/**
 * The driver who has the vehicle now: the first one not done yet (or the
 * last one, once everyone is done). Warehouse stock goes onto their record so
 * a hand-over carries it on to the next driver.
 */
export function currentHolder(drivers: TripDriver[]): TripDriver {
    return (
        drivers.find((d) => d.status !== 'completed') ??
        drivers[drivers.length - 1]
    );
}

/**
 * One trip: one vehicle for the day with every driver who takes it out, the
 * stock loaded on it from the warehouse, and each driver's own card below.
 */
export function TripGroup({
    drivers,
    warehouse,
    onAddDriver,
    children,
}: {
    /** In shift order. */
    drivers: TripDriver[];
    warehouse: WarehouseStock;
    onAddDriver: () => void;
    /** The drivers' own cards. */
    children: ReactNode;
}) {
    const [loading, setLoading] = useState(false);
    const first = drivers[0];
    const orders = drivers.flatMap((d) => d.orders);
    const delivered = orders.filter((o) => isDelivered(o.status)).length;
    const pickups = drivers.flatMap((d) => d.pickups);
    const loads = drivers.flatMap((d) =>
        d.loads.map((load) => ({ ...load, trip: d })),
    );

    return (
        <section className="rounded-3xl border-2 border-brand-orange/25 bg-brand-orange/[0.03] p-3 sm:p-4">
            <header className="flex flex-wrap items-start gap-3 px-1 pb-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-orange text-white">
                    <Truck className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 basis-48">
                    <h2 className="text-xl leading-tight font-bold">
                        {t('Trip :number', { number: first.trip_number })}
                        <span className="ms-2 rounded-md border bg-card px-2 py-0.5 align-middle text-sm tracking-wide tabular-nums">
                            {first.vehicle.plate_number}
                        </span>
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-1 text-sm font-medium text-muted-foreground">
                        {first.vehicle.name && (
                            <span>{first.vehicle.name} ·</span>
                        )}
                        {drivers.map((d, i) => (
                            <span
                                key={d.id}
                                className="inline-flex items-center gap-1"
                            >
                                {i > 0 && (
                                    <ArrowRight
                                        className="size-3.5 rtl:rotate-180"
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="font-semibold text-foreground">
                                    {d.driver.name}
                                </span>
                            </span>
                        ))}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <TripDates trip={first} />
                        <Pill
                            tone={
                                orders.length > 0 && delivered === orders.length
                                    ? 'good'
                                    : 'muted'
                            }
                        >
                            {t(':delivered of :count delivered', {
                                delivered,
                                count: orders.length,
                            })}
                        </Pill>
                        {pickups.length > 0 && (
                            <Pill tone="muted">
                                {t(':count vendor pickups', {
                                    count: pickups.length,
                                })}
                            </Pill>
                        )}
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {/* Nothing is loaded onto a trip that every driver has ended. */}
                    {drivers.some((d) => !d.ended_at) && (
                        <Button
                            variant="outline"
                            onClick={() => setLoading(true)}
                            className="h-11 rounded-xl bg-card px-4 font-semibold"
                        >
                            <PackagePlus />
                            {t('Load from warehouse')}
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        onClick={onAddDriver}
                        className="h-11 rounded-xl bg-card px-4 font-semibold"
                    >
                        <UserPlus />
                        {t('Add driver to this trip')}
                    </Button>
                </div>
            </header>

            {/* Stock taken from the warehouse for this trip */}
            {loads.length > 0 && (
                <div className="mb-3 rounded-2xl border bg-card">
                    <h3 className="flex items-center gap-2 px-4 pt-3 text-sm font-bold">
                        <Warehouse
                            className="size-4 text-muted-foreground"
                            aria-hidden="true"
                        />
                        {t('From the warehouse')}
                    </h3>
                    <ul className="divide-y">
                        {loads.map((load) => (
                            <li
                                key={load.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm"
                            >
                                <TypeBadge type={load.poultry_type} />
                                <span className="font-semibold tabular-nums">
                                    {formatQtyLong(
                                        load.poultry_type,
                                        load.quantity,
                                    )}
                                </span>
                                {drivers.length > 1 && (
                                    <span className="text-muted-foreground">
                                        {t('with :name', {
                                            name: load.trip.driver.name,
                                        })}
                                    </span>
                                )}
                                {load.note && (
                                    <span className="text-xs text-muted-foreground italic">
                                        {load.note}
                                    </span>
                                )}
                                {/* An ended trip has nothing left to take back. */}
                                {!load.trip.ended_at && (
                                    <PostButton
                                        action={AssignmentController.unload.form(
                                            [load.trip.id, load.id],
                                        )}
                                        variant="ghost"
                                        className="ms-auto h-9 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground"
                                        title={t(
                                            'Entered by mistake: put it back in the warehouse',
                                        )}
                                    >
                                        <Undo2 />
                                        {t('Take back')}
                                    </PostButton>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
                {children}
            </div>

            <LoadDialog
                open={loading}
                onOpenChange={setLoading}
                drivers={drivers}
                warehouse={warehouse}
            />
        </section>
    );
}

/** Take birds from the warehouse and put them on this trip's vehicle. */
function LoadDialog({
    open,
    onOpenChange,
    drivers,
    warehouse,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    drivers: TripDriver[];
    warehouse: WarehouseStock;
}) {
    const inStock = POULTRY_TYPES.map((p) => p.value).filter(
        (type) => (warehouse[type] ?? 0) > 0,
    );
    const holder = currentHolder(drivers);
    const [type, setType] = useState<PoultryType>(inStock[0] ?? 'broiler');
    const [tripId, setTripId] = useState(String(holder.id));
    const [openedFor, setOpenedFor] = useState(open);

    // Start fresh each time the dialog opens.
    if (open !== openedFor) {
        setOpenedFor(open);

        if (open) {
            setType(inStock[0] ?? 'broiler');
            setTripId(String(holder.id));
        }
    }

    const available = warehouse[type] ?? 0;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Load from warehouse')}
            description={t(
                'Birds we already have in the warehouse, put on :plate_number for this trip. They are taken off the warehouse stock.',
                { plate_number: drivers[0].vehicle.plate_number },
            )}
            action={AssignmentController.load.form(Number(tripId))}
            submitLabel={t('Load on vehicle')}
            canSubmit={inStock.length > 0}
        >
            {(errors) =>
                inStock.length === 0 ? (
                    <p className="rounded-xl bg-muted p-4 text-sm font-medium text-muted-foreground">
                        {t('The warehouse is empty right now.')}
                    </p>
                ) : (
                    <>
                        <Field label={t('What?')} error={errors.poultry_type}>
                            <TypePicker
                                name="poultry_type"
                                value={type}
                                onChange={setType}
                                types={inStock}
                            />
                        </Field>

                        <Field
                            label={t('How much?')}
                            htmlFor="load-quantity"
                            error={errors.quantity ?? errors.unit}
                            hint={t('The warehouse has :quantity.', {
                                quantity: formatQty(type, available),
                            })}
                        >
                            <QuantityInput
                                key={type}
                                id="load-quantity"
                                type={type}
                                autoFocus
                            />
                        </Field>

                        {drivers.length > 1 && (
                            <Field
                                label={t('Which driver takes it?')}
                                hint={t(
                                    'Usually the driver who has the vehicle now.',
                                )}
                            >
                                <Select
                                    value={tripId}
                                    onValueChange={setTripId}
                                >
                                    <SelectTrigger className="h-12 w-full text-base">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {drivers.map((d) => (
                                            <SelectItem
                                                key={d.id}
                                                value={String(d.id)}
                                                className="py-2.5 text-base"
                                            >
                                                {d.driver.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </Field>
                        )}

                        <Field
                            label={t('Note')}
                            htmlFor="load-note"
                            optional
                            error={errors.note}
                        >
                            <Input
                                id="load-note"
                                name="note"
                                maxLength={500}
                                className="h-12"
                            />
                        </Field>
                    </>
                )
            }
        </FormDialog>
    );
}
