import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    CalendarCheck,
    Download,
    Flag,
    PartyPopper,
    RefreshCw,
    Route,
    Truck,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import DriverController from '@/actions/App/Http/Controllers/DriverController';
import {
    EmptyState,
    Field,
    FormDialog,
    QuantityInput,
    Segmented,
    TypeBadge,
} from '@/components/app';
import {
    DeliveryCard,
    DeliveryDone,
    DeliveryLocked,
} from '@/components/driver/delivery-card';
import { PickupCard } from '@/components/driver/pickup-card';
import { TaskHeader } from '@/components/driver/task-header';
import type { TaskSummary } from '@/components/driver/task-header';
import { VehicleStockDetails } from '@/components/driver/vehicle-stock';
import type { VehicleStock } from '@/components/driver/vehicle-stock';
import {
    FinishGuaranteeButton,
    GuaranteeDialog,
    GuaranteePill,
    guaranteeText,
    GuaranteeToggle,
} from '@/components/purchasing/guarantee';
import { DeliverDialog } from '@/components/orders/deliver-dialog';
import { EndTripDialog, stockText } from '@/components/fleet/end-trip-dialog';
import {
    DriverTransferCard,
    ReceiveTransferDialog,
} from '@/components/fleet/transfers';
import { RouteRoad } from '@/components/route/route-road';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { addDays, formatDayLong, formatDayShort } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, formatQtyLong } from '@/lib/poultry';
import { isOpenOrder, tripStops, truckPlace } from '@/lib/trip-route';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as driverIndex, pdf as driverPdf } from '@/routes/driver';
import type { Order, Pickup, Trip, TripTransfer } from '@/types/app';

/** One trip with what was sent to the driver for it. */
type TripTasks = {
    trip: Trip;
    pickups: Pickup[];
    deliveries: Order[];
    /** Birds to take from another vehicle, or to give to one. */
    transfers: TripTransfer[];
    /** Before the delivery date: when the orders show, and how many there are. */
    deliveries_later: { date: string; count: number } | null;
    vehicle_stock: VehicleStock;
    /** Who has the vehicle after this driver today: what is left stays on it for them. */
    next_driver: string | null;
    /** Taken on guarantee on this vehicle today, also by the drivers before: gone through before the trip ends. */
    guarantees: Pickup[];
    summary: TaskSummary & { transfers_to_give: number };
};

type Props = {
    date: string;
    /** The trips not ended: delivering today, or made today for a later day. */
    trips: TripTasks[];
    /** The list is empty because the trip was ended. */
    trip_ended: boolean;
};

const FAIL_REASONS = [
    'Shop was closed',
    'Customer said no',
    'Could not find the place',
    'Not enough stock',
];

export default function DriverTasks({ date, trips, trip_ended: ended }: Props) {
    const { can } = usePage().props.auth;
    const [collecting, setCollecting] = useState<Pickup | null>(null);
    const [finishing, setFinishing] = useState<Pickup | null>(null);
    const [delivering, setDelivering] = useState<Order | null>(null);
    const [receiving, setReceiving] = useState<TripTransfer | null>(null);
    const [failing, setFailing] = useState<Order | null>(null);
    const [tab, setTab] = useState<'route' | 'stock'>('route');
    const [ending, setEnding] = useState(false);
    const [tripId, setTripId] = useState<number | null>(null);
    // The chosen trip, or the first one when it was ended meanwhile.
    const current = trips.find((w) => w.trip.id === tripId) ?? trips[0];

    if (!current) {
        return (
            <Shell>
                <EmptyState
                    icon={ended ? PartyPopper : Truck}
                    title={
                        ended
                            ? t('Trip ended. Well done!')
                            : t('No vehicle given to you today')
                    }
                    description={
                        <span className="text-base">
                            {ended
                                ? t(
                                      'Your next trip shows here when the office sends it.',
                                  )
                                : t('Ask the office.')}
                            <span className="mt-1 block text-sm">
                                {formatDayLong(date)}
                            </span>
                        </span>
                    }
                    action={
                        <div className="grid gap-2">
                            <Button
                                onClick={() => router.reload()}
                                className="h-14 rounded-xl px-6 text-lg font-bold"
                            >
                                <RefreshCw className="size-5" />
                                {t('Check again')}
                            </Button>
                            {can.operations && (
                                <Button
                                    variant="outline"
                                    asChild
                                    className="h-12 rounded-xl px-5 text-base font-semibold"
                                >
                                    <Link href={assignmentsIndex()}>
                                        <CalendarCheck />
                                        {t("Today's drivers")}
                                    </Link>
                                </Button>
                            )}
                        </div>
                    }
                    className="bg-card py-14"
                />
            </Shell>
        );
    }

    const {
        trip,
        pickups,
        deliveries,
        transfers,
        deliveries_later: later,
        vehicle_stock: stock,
        next_driver: handTo,
        guarantees,
        summary,
    } = current;
    const left = stock.types
        .filter((row) => row.on_vehicle >= 0.01)
        .map((row) => ({
            poultry_type: row.poultry_type,
            quantity: row.on_vehicle,
        }));
    // With a driver after this one, nothing has to be unloaded.
    const unloading = left.length > 0 && !handTo;
    // First say where the guarantee poultry went, then the trip can end.
    const openGuarantees = guarantees.filter((p) => !p.guarantee?.finished);

    // In route order: only the first one can be worked on, the rest wait their turn.
    const todo = deliveries.filter(isOpenOrder);
    const finished = deliveries.filter((order) => !isOpenOrder(order));
    const road = tripStops(deliveries).map((stop, i) => ({
        ...stop,
        state: deliveries[i].locked
            ? ('locked' as const)
            : stop.state === 'todo'
              ? ('next' as const)
              : stop.state,
    }));
    const total = summary.pickups_total + summary.deliveries_total;
    // Before the delivery date only the vendors can be finished.
    const allDone =
        !later &&
        total > 0 &&
        summary.transfers_to_give === 0 &&
        summary.pickups_done + summary.deliveries_done === total;

    return (
        <Shell>
            {trips.length > 1 && (
                <Segmented
                    label={t('Which trip')}
                    value={String(trip.id)}
                    onChange={(id) => setTripId(Number(id))}
                    options={trips.map((w) => ({
                        value: String(w.trip.id),
                        label: dayName(w.trip.date, date),
                        count: w.pickups.length + w.deliveries.length,
                    }))}
                    className="h-14 [&>button]:flex-1 [&>button]:justify-center [&>button]:text-base"
                />
            )}

            <TaskHeader trip={trip} date={trip.date} summary={summary} />

            <Button
                asChild
                variant="outline"
                className="h-12 w-full rounded-xl text-base font-semibold"
            >
                <a href={driverPdf.url({ query: { date } })} download>
                    <Download className="size-5" />
                    {t('Download PDF')}
                </a>
            </Button>

            <Segmented
                label={t('Show')}
                value={tab}
                onChange={setTab}
                options={[
                    { value: 'route', label: t('Route'), icon: Route },
                    { value: 'stock', label: t('In the vehicle'), icon: Truck },
                ]}
                className="h-14 [&>button]:flex-1 [&>button]:justify-center [&>button]:text-lg"
            />

            {allDone && (
                <section className="grid gap-3 rounded-2xl border-2 border-status-good/50 bg-status-good/10 p-4">
                    <h2 className="flex items-center gap-3 text-lg font-bold text-status-good-text">
                        <PartyPopper
                            className="size-7 shrink-0"
                            aria-hidden="true"
                        />
                        {t('Everything is collected and delivered.')}
                    </h2>
                    {guarantees.length > 0 && (
                        <GuaranteesAtEnd
                            items={guarantees}
                            onOpen={setFinishing}
                        />
                    )}
                    <p className="text-base">
                        {openGuarantees.length > 0
                            ? t(
                                  'First finish the guarantee, then end the trip. If you cannot, end the trip and the office does it.',
                              )
                            : unloading
                              ? t(
                                    'There is still :stock in the vehicle. Give it back in the warehouse and end the trip.',
                                    { stock: stockText(left) },
                                )
                              : left.length > 0
                                ? t(
                                      ':stock stays in the vehicle for :name. End the trip to hand it over.',
                                      { stock: stockText(left), name: handTo },
                                  )
                                : t(
                                      'The vehicle is empty. End the trip to clear it from your screen.',
                                  )}
                    </p>
                    <Button
                        onClick={() => setEnding(true)}
                        className="h-14 w-full rounded-xl text-lg font-bold"
                    >
                        <Flag className="size-6" />
                        {t('End trip')}
                    </Button>
                </section>
            )}

            {tab === 'stock' && <VehicleStockDetails stock={stock} />}

            {tab === 'route' && (
                <>
                    <Step
                        number={1}
                        title={t('Collect from vendors')}
                        done={summary.pickups_done}
                        total={summary.pickups_total}
                    >
                        {pickups.length === 0 ? (
                            <Nothing>{t('Nothing to collect yet.')}</Nothing>
                        ) : (
                            pickups.map((pickup) => (
                                <PickupCard
                                    key={pickup.id}
                                    pickup={pickup}
                                    onCollect={() => setCollecting(pickup)}
                                    onGuarantee={() => setFinishing(pickup)}
                                />
                            ))
                        )}
                    </Step>

                    {transfers.length > 0 && (
                        <section className="grid gap-3">
                            <h2 className="text-xl font-bold">
                                {t('From vehicle to vehicle')}
                            </h2>
                            {transfers.map((transfer) => (
                                <DriverTransferCard
                                    key={transfer.id}
                                    transfer={transfer}
                                    tripId={trip.id}
                                    onReceive={() => setReceiving(transfer)}
                                />
                            ))}
                        </section>
                    )}

                    <Step
                        number={2}
                        title={t('Deliver to customers')}
                        done={summary.deliveries_done}
                        total={summary.deliveries_total}
                    >
                        {later ? (
                            <Nothing>
                                {later.count > 0
                                    ? t(
                                          ':count order(s) will show here on :date.',
                                          {
                                              count: later.count,
                                              date: formatDayLong(later.date),
                                          },
                                      )
                                    : t(
                                          'The orders show here on the delivery date, :date.',
                                          { date: formatDayLong(later.date) },
                                      )}
                            </Nothing>
                        ) : deliveries.length === 0 ? (
                            <Nothing>{t('No deliveries yet.')}</Nothing>
                        ) : (
                            <>
                                <div className="route-ground rounded-2xl border pt-1">
                                    <RouteRoad
                                        compact
                                        stops={road}
                                        truckAt={truckPlace(deliveries)}
                                        moving={
                                            todo[0]?.status === 'in_transit'
                                        }
                                        label={t(':done of :count stops done', {
                                            done: finished.length,
                                            count: deliveries.length,
                                        })}
                                    />
                                </div>
                                {todo.map((order) =>
                                    order.locked ? (
                                        <DeliveryLocked
                                            key={order.id}
                                            order={order}
                                        />
                                    ) : (
                                        <DeliveryCard
                                            key={order.id}
                                            order={order}
                                            stock={stock.types}
                                            others={deliveries}
                                            onDeliver={() =>
                                                setDelivering(order)
                                            }
                                            onFail={() => setFailing(order)}
                                        />
                                    ),
                                )}
                                {finished.map((order) => (
                                    <DeliveryDone
                                        key={order.id}
                                        order={order}
                                    />
                                ))}
                            </>
                        )}
                    </Step>

                    {!allDone && total > 0 && (
                        <p className="text-center text-base text-muted-foreground">
                            {t(
                                'When every pickup and delivery is finished, you can end the trip here.',
                            )}
                        </p>
                    )}
                </>
            )}

            <EndTripDialog
                trip={
                    ending
                        ? {
                              label: `${trip.vehicle.plate_number} · ${formatDayLong(trip.date)}`,
                              openOrders: todo.length,
                              openPickups:
                                  summary.pickups_total - summary.pickups_done,
                              openTransfers: summary.transfers_to_give,
                              left,
                              handTo,
                          }
                        : null
                }
                endAction={DriverController.endTrip.form(trip.id)}
                onClose={() => setEnding(false)}
            />

            {/* Taken from another vehicle on the road */}
            <ReceiveTransferDialog
                transfer={receiving}
                action={(id) => DriverController.receiveTransfer.form(id)}
                onClose={() => setReceiving(null)}
            />

            {/* Collected from a vendor */}
            <FormDialog
                open={collecting !== null}
                onOpenChange={(open) => !open && setCollecting(null)}
                title={t('How much did you collect?')}
                description={collecting?.vendor.name ?? ''}
                action={
                    collecting
                        ? DriverController.collect.form(collecting.id)
                        : null
                }
                submitLabel={t('Save')}
                formKey={collecting?.id}
            >
                {(errors) =>
                    collecting && (
                        <>
                            <input
                                type="hidden"
                                name="poultry_type"
                                value={collecting.poultry_type}
                            />
                            <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
                                <TypeBadge type={collecting.poultry_type} />
                                {t('Planned: :quantity', {
                                    quantity: formatQtyLong(
                                        collecting.poultry_type,
                                        collecting.quantity,
                                    ),
                                })}
                            </p>
                            <Field
                                label={t('Collected')}
                                htmlFor="collect-quantity"
                                error={errors.quantity ?? errors.unit}
                            >
                                <QuantityInput
                                    id="collect-quantity"
                                    type={collecting.poultry_type}
                                    defaultValue={collecting.quantity}
                                    autoFocus
                                />
                            </Field>
                            <GuaranteeToggle
                                defaultOn={collecting.on_guarantee}
                            />
                        </>
                    )
                }
            </FormDialog>

            {/* Taken on guarantee: what was delivered, and where the rest went */}
            <GuaranteeDialog
                item={finishing}
                action={(id) => DriverController.finishGuarantee.form(id)}
                showMoney={false}
                onClose={() => setFinishing(null)}
            />

            {/* Delivered to a customer */}
            <DeliverDialog
                order={delivering}
                onClose={() => setDelivering(null)}
                action={(id) => DriverController.deliver.form(id)}
                stock={stock.types}
                others={deliveries}
            />

            {/* Could not deliver */}
            <FormDialog
                open={failing !== null}
                onOpenChange={(open) => !open && setFailing(null)}
                title={t('Not delivered')}
                description={failing?.customer?.name ?? ''}
                action={failing ? DriverController.fail.form(failing.id) : null}
                submitLabel={t('Save')}
                destructive
                formKey={failing?.id}
            >
                {(errors) => <FailFields error={errors.reason} />}
            </FormDialog>
        </Shell>
    );
}

/** The end of the trip: every guarantee pickup with where it went, or the button to say it. */
function GuaranteesAtEnd({
    items,
    onOpen,
}: {
    items: Pickup[];
    onOpen: (item: Pickup) => void;
}) {
    return (
        <ul className="grid gap-2">
            {items.map((item) => (
                <li
                    key={item.id}
                    className="grid gap-2 rounded-xl border bg-card p-3"
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-bold">
                            {item.vendor.name}
                        </span>
                        <TypeBadge type={item.poultry_type} />
                        <GuaranteePill />
                    </div>
                    <p className="text-base font-semibold tabular-nums">
                        {t('Picked :quantity', {
                            quantity: formatQtyLong(
                                item.poultry_type,
                                item.collected_quantity ?? 0,
                            ),
                        })}
                    </p>
                    <p className="text-base text-muted-foreground tabular-nums">
                        {guaranteeText(item)}
                        {!item.guarantee?.finished &&
                            ` · ${t('Left: :quantity', {
                                quantity: formatQty(
                                    item.poultry_type,
                                    item.guarantee?.left ?? 0,
                                ),
                            })}`}
                    </p>
                    {item.guarantee?.finished ? (
                        <Button
                            variant="outline"
                            onClick={() => onOpen(item)}
                            className="h-12 rounded-xl text-base font-bold"
                        >
                            {t('Correct the guarantee')}
                        </Button>
                    ) : (
                        <FinishGuaranteeButton
                            onClick={() => onOpen(item)}
                            className="h-14 w-full text-lg"
                        />
                    )}
                </li>
            ))}
        </ul>
    );
}

/** "Today", "Tomorrow", or the date of any other day. */
function dayName(day: string, today: string): string {
    return day === today
        ? t('Today')
        : day === addDays(today, 1)
          ? t('Tomorrow')
          : formatDayShort(day);
}

/** Phone-sized single column. */
function Shell({ children }: { children: ReactNode }) {
    return (
        <>
            <Head title={t('My tasks')} />
            <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-4 pb-10 md:p-6">
                {children}
            </div>
        </>
    );
}

function Step({
    number,
    title,
    done,
    total,
    children,
}: {
    number: number;
    title: string;
    done?: number;
    total?: number;
    children: ReactNode;
}) {
    const complete = total !== undefined && total > 0 && done === total;

    return (
        <section className="grid grid-cols-1 gap-3">
            <h2 className="flex items-center gap-3 text-xl font-bold">
                <span
                    className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-full text-lg text-white',
                        complete ? 'bg-status-good' : 'bg-brand-orange',
                    )}
                >
                    {number}
                </span>
                <span className="min-w-0 flex-1">{title}</span>
                {total !== undefined && total > 0 && (
                    <span
                        dir="ltr"
                        className="text-lg text-muted-foreground tabular-nums"
                    >
                        {done} / {total}
                    </span>
                )}
            </h2>
            {children}
        </section>
    );
}

function Nothing({ children }: { children: ReactNode }) {
    return (
        <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-base font-semibold text-muted-foreground">
            {children}
        </p>
    );
}

/** Reason for a failed delivery: tap a common one or type it. */
function FailFields({ error }: { error?: string }) {
    const [reason, setReason] = useState('');

    return (
        <Field label={t('What happened?')} htmlFor="fail-reason" error={error}>
            <div className="grid grid-cols-2 gap-2">
                {FAIL_REASONS.map((option) => (
                    <button
                        key={option}
                        type="button"
                        onClick={() => setReason(option)}
                        aria-pressed={reason === option}
                        className={cn(
                            'min-h-14 rounded-xl border-2 px-3 py-2 text-base font-bold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                            reason === option
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-card hover:bg-muted',
                        )}
                    >
                        {t(option)}
                    </button>
                ))}
            </div>
            <Textarea
                id="fail-reason"
                name="reason"
                required
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('Or write it here')}
                className="text-base"
            />
        </Field>
    );
}

DriverTasks.layout = {
    breadcrumbs: [{ title: t('My tasks'), href: driverIndex() }],
};
