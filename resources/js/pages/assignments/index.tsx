import { Link } from '@inertiajs/react';
import { CalendarClock, Plus, Repeat, Truck, Users } from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import {
    DateNav,
    EmptyState,
    FormDialog,
    Page,
    PostButton,
} from '@/components/app';
import { EndTripDialog } from '@/components/fleet/end-trip-dialog';
import { DayPdfs } from '@/components/reports/day-pdfs';
import { HandoverDialog } from '@/components/fleet/handover-dialog';
import { SaleDialog } from '@/components/fleet/sale-dialog';
import { ShareOrdersDialog } from '@/components/fleet/share-orders-dialog';
import { TakeFromDialog } from '@/components/fleet/transfers';
import type { TakeFrom } from '@/components/fleet/transfers';
import { TripCard } from '@/components/fleet/trip-card';
import type { TripWithTasks } from '@/components/fleet/trip-card';
import { TripFormDialog } from '@/components/fleet/trip-form-dialog';
import { TripGroup } from '@/components/fleet/trip-group';
import type { TripDriver, WarehouseStock } from '@/components/fleet/trip-group';
import { UnassignedPanel } from '@/components/fleet/unassigned-panel';
import type { GivenTo } from '@/components/fleet/unassigned-panel';
import {
    SendRestDialog,
    SplitOrderDialog,
} from '@/components/orders/split-dialogs';
import { TripRouteDialog } from '@/components/route/trip-route-dialog';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { isOpenOrder } from '@/lib/trip-route';
import { formatDayShort } from '@/lib/format';
import { groupTrips, neighbours } from '@/lib/trips';
import { index as assignmentsIndex } from '@/routes/assignments';
import { trips as tripsIndex } from '@/routes/settlements';
import { index as driversIndex } from '@/routes/drivers';
import { index as vehiclesIndex } from '@/routes/vehicles';
import type {
    DateNavProps,
    Driver,
    Order,
    Pickup,
    Trip,
    Vehicle,
} from '@/types/app';

type Props = DateNavProps & {
    trips: TripDriver[];
    /** Made on this day, delivering later: their vendors can be collected already. */
    laterTrips: Trip[];
    /** What the warehouse has now, per poultry type. */
    warehouse: WarehouseStock;
    unassignedOrders: Order[];
    unassignedPickups: Pickup[];
    /** Active drivers and vehicles only. */
    drivers: Driver[];
    vehicles: Vehicle[];
    /** The last working day's drivers, offered while this day has no trip. */
    repeat: { date: string; drivers: string[] } | null;
};

export default function Assignments({
    trips,
    laterTrips,
    warehouse,
    unassignedOrders,
    unassignedPickups,
    drivers,
    vehicles,
    repeat,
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
    // The trip whose route is being looked at; opens by itself after giving orders.
    const [routeOf, setRouteOf] = useState<GivenTo | null>(null);
    const [handingOver, setHandingOver] = useState<TripWithTasks | null>(null);
    const [endingId, setEndingId] = useState<number | null>(null);
    const [sharing, setSharing] = useState(false);
    const [splitting, setSplitting] = useState<{
        order: Order;
        tooMuch?: number;
    } | null>(null);
    const [sendingRest, setSendingRest] = useState<Order | null>(null);
    const [taking, setTaking] = useState<TakeFrom | null>(null);
    // The trip somebody bought from on the way; looked up again so it has today's stock.
    const [sellingId, setSellingId] = useState<number | null>(null);
    const selling = trips.find((trip) => trip.id === sellingId) ?? null;
    const running = trips.filter((trip) => !trip.ended_at);
    /** Kg a vehicle can spare (null = not known). */
    const room = (trip: Trip): number | null => {
        const load = trips.find((o) => o.id === trip.id)?.load;

        return !load || load.limit === null ? null : load.limit - load.needs;
    };
    // Looked up again after unloading, so the pop-up sees the empty vehicle.
    const ending = trips.find((trip) => trip.id === endingId) ?? null;

    // Nothing can be paired until there is at least one of each.
    const canAdd = drivers.length > 0 && vehicles.length > 0;
    const hasUnassigned =
        unassignedOrders.length > 0 || unassignedPickups.length > 0;
    const addTrip = () => setForm({ open: true, trip: null });

    return (
        <Page
            eyebrow={t('Deliver')}
            title={t('Trips')}
            description={t(
                "A trip has a created date, a delivery date, one vehicle and one or more drivers. Give it vendors and orders: they show on the driver's phone at once. Every driver sees only their own work.",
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
                            {t('Trip report')}
                        </Link>
                    </Button>
                    {canAdd && (
                        <Button
                            onClick={addTrip}
                            className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                        >
                            <Plus />
                            {t('New trip')}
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
            <DayPdfs date={nav.date} />

            {hasUnassigned && (
                <UnassignedPanel
                    orders={unassignedOrders}
                    pickups={unassignedPickups}
                    trips={[...trips, ...laterTrips]}
                    drivers={drivers}
                    vehicles={vehicles}
                    date={nav.date}
                    today={nav.today}
                    onGiven={setRouteOf}
                    onShare={
                        running.length > 0 ? () => setSharing(true) : undefined
                    }
                />
            )}

            {!canAdd && (
                <EmptyState
                    icon={Users}
                    title={
                        drivers.length === 0 && vehicles.length === 0
                            ? t('No drivers or vehicles yet')
                            : drivers.length === 0
                              ? t('No drivers yet')
                              : t('No vehicles yet')
                    }
                    description={t(
                        'First add your drivers and your vehicles. Then come back here to choose who drives what.',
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
                                    ? t('Add drivers')
                                    : t('Add vehicles')}
                            </Link>
                        </Button>
                    }
                    className="bg-card"
                />
            )}

            {laterTrips.length > 0 && <LaterTrips trips={laterTrips} />}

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
                                        onRoute={() =>
                                            setRouteOf({ tripId: trip.id })
                                        }
                                        onEnd={() => setEndingId(trip.id)}
                                        onSplit={(order, tooMuch) =>
                                            setSplitting({ order, tooMuch })
                                        }
                                        onSendRest={setSendingRest}
                                        onSell={() => setSellingId(trip.id)}
                                        onTakeFrom={(quantity, order) =>
                                            setTaking({
                                                trip,
                                                orders: trip.orders.filter(
                                                    isOpenOrder,
                                                ),
                                                quantity,
                                                orderId: order?.id ?? null,
                                            })
                                        }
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
                        title={t('No trips for this day yet')}
                        description={
                            repeat
                                ? t(
                                      'One press makes the same trips as :date: :drivers. Or make a new trip.',
                                      {
                                          date: formatDayShort(repeat.date),
                                          drivers: repeat.drivers.join(', '),
                                      },
                                  )
                                : t(
                                      'Make a trip: choose the day, the vehicle and the driver(s). Then give it vendors and orders.',
                                  )
                        }
                        action={
                            <div className="flex flex-wrap justify-center gap-2">
                                {repeat && (
                                    <PostButton
                                        action={AssignmentController.repeat.form()}
                                        data={{ trip_date: nav.date }}
                                        className="h-12 rounded-xl px-5 text-base font-bold"
                                    >
                                        <Repeat />
                                        {t('Same trips as :date', {
                                            date: formatDayShort(repeat.date),
                                        })}
                                    </PostButton>
                                )}
                                <Button
                                    onClick={addTrip}
                                    variant={repeat ? 'outline' : 'default'}
                                    className="h-12 rounded-xl px-5 text-base font-bold"
                                >
                                    <Plus />
                                    {t('New trip')}
                                </Button>
                            </div>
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
                today={nav.today}
                drivers={drivers}
                vehicles={vehicles}
                trips={[...trips, ...laterTrips]}
                dateLocked={
                    form.trip !== null &&
                    trips.some(
                        (row) =>
                            row.trip_number === form.trip?.trip_number &&
                            (row.orders.length > 0 ||
                                row.pickups.length > 0 ||
                                row.loads.length > 0),
                    )
                }
                vehicleFor={
                    form.joining
                        ? {
                              vehicle: form.joining.vehicle,
                              number: form.joining.trip_number,
                          }
                        : null
                }
            />

            <TripRouteDialog
                trip={
                    routeOf
                        ? (trips.find((trip) =>
                              routeOf.tripId
                                  ? trip.id === routeOf.tripId
                                  : trip.driver.id === routeOf.driverId,
                          ) ?? null)
                        : null
                }
                onClose={() => setRouteOf(null)}
            />

            <HandoverDialog
                trip={handingOver}
                next={handingOver ? neighbours(handingOver, trips).next : null}
                onClose={() => setHandingOver(null)}
            />

            {sharing && (
                <ShareOrdersDialog
                    onClose={() => setSharing(false)}
                    trips={running}
                    date={nav.date}
                />
            )}
            <SplitOrderDialog
                order={splitting?.order ?? null}
                suggested={splitting?.tooMuch}
                trips={trips}
                onClose={() => setSplitting(null)}
            />
            <SendRestDialog
                order={sendingRest}
                trips={trips}
                onClose={() => setSendingRest(null)}
            />
            <TakeFromDialog
                take={taking}
                trips={trips}
                room={room}
                onClose={() => setTaking(null)}
            />

            {selling && (
                <SaleDialog
                    key={selling.id}
                    trip={selling}
                    onClose={() => setSellingId(null)}
                />
            )}

            <EndTripDialog
                trip={
                    ending && {
                        label: ending.label,
                        openOrders: ending.orders.filter(isOpenOrder).length,
                        openPickups: ending.pickups.filter(
                            (p) => p.status === 'pending',
                        ).length,
                        openTransfers: ending.transfers.filter(
                            (o) =>
                                o.status === 'pending' &&
                                o.from.trip_id === ending.id,
                        ).length,
                        left: ending.left,
                        handTo:
                            neighbours(ending, trips).next?.driver.name ?? null,
                    }
                }
                endAction={
                    ending ? AssignmentController.end.form(ending.id) : null
                }
                onClose={() => setEndingId(null)}
                canTakeBack
            />

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t('Remove this driver from the day?')}
                description={
                    removing
                        ? t(
                              ':label. Their pickups and deliveries go back to "Not given to anyone yet".',
                              { label: removing.label },
                          )
                        : ''
                }
                action={
                    removing
                        ? AssignmentController.destroy.form(removing.id)
                        : null
                }
                submitLabel={t('Remove driver')}
                destructive
            />
        </Page>
    );
}

/** Trips made on this day for a later delivery date, each a link to its own day. */
function LaterTrips({ trips }: { trips: Trip[] }) {
    return (
        <section className="grid gap-2.5 rounded-2xl border bg-card p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
                <CalendarClock
                    className="size-4 text-brand-orange"
                    aria-hidden="true"
                />
                {t('Created on this day, delivering later')}
            </h2>
            <ul className="flex flex-wrap gap-2">
                {groupTrips(trips).map((group) => (
                    <li key={group[0].id}>
                        <Link
                            href={assignmentsIndex.url({
                                query: { date: group[0].date },
                            })}
                            className="flex flex-wrap items-center gap-x-2 rounded-xl border px-3 py-2 text-sm font-semibold hover:bg-muted/60"
                        >
                            {t('Trip :number', {
                                number: group[0].trip_number ?? 1,
                            })}
                            <span className="tabular-nums">
                                {group[0].vehicle.plate_number}
                            </span>
                            <span className="text-muted-foreground">
                                {group.map((row) => row.driver.name).join(', ')}
                            </span>
                            <span className="text-brand-orange">
                                {t('Delivers :date', {
                                    date: formatDayShort(group[0].date),
                                })}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

Assignments.layout = {
    breadcrumbs: [{ title: t('Trips & drivers'), href: assignmentsIndex() }],
};
