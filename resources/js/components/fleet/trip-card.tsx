import { Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    ArrowDownToLine,
    ArrowRightLeft,
    CheckCircle2,
    Flag,
    PackageCheck,
    Pencil,
    Phone,
    RotateCcw,
    Route,
    ShoppingBag,
    Smartphone,
    Split,
    Store,
    Trash2,
    Truck,
    Undo2,
    Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import {
    OnPhonePill,
    OrderStatusPill,
    PickupStatusPill,
    Pill,
    PostButton,
    TypeBadge,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import {
    ReceiveTransferDialog,
    TransferRow,
} from '@/components/fleet/transfers';
import { SplitNote, SplitPill } from '@/components/orders/split-note';
import { TripStatusPill } from '@/components/fleet/trip-status-pill';
import type { LeftOver } from '@/components/fleet/end-trip-dialog';
import { RouteRoad } from '@/components/route/route-road';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import {
    farmText,
    formatDeliveryQty,
    formatQty,
    formatQtyLong,
} from '@/lib/poultry';
import { tripStops, truckPlace } from '@/lib/trip-route';
import { shiftLabel } from '@/lib/trips';
import { index as ordersIndex } from '@/routes/orders';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
import type { Order, Pickup, Trip, TripTransfer } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

/** A driver + vehicle for the day, with the work they were given. */
export type TripWithTasks = Trip & {
    orders: Order[];
    pickups: Pickup[];
    /** Still on the vehicle, per type. */
    left: LeftOver[];
    /** In kg: what it has to bring, and what it can (limit = on it or coming, and what fits). */
    load: {
        needs: number;
        has: number | null;
        capacity: number | null;
        limit: number | null;
    };
    /** Birds it takes from another vehicle, or gives to one. */
    transfers: TripTransfer[];
};

const OPEN = ['needs_confirmation', 'pending', 'collected', 'in_transit'];

const isDelivered = (order: Order) =>
    order.status === 'delivered' || order.status === 'partially_delivered';

export function TripCard({
    trip,
    previous,
    next,
    onEdit,
    onRemove,
    onHandOver,
    onRoute,
    onEnd,
    onSplit,
    onSendRest,
    onTakeFrom,
    onSell,
}: {
    trip: TripWithTasks;
    /** The driver who has this vehicle before this one today (shared vehicle). */
    previous?: Trip | null;
    /** The driver who takes this vehicle over after this one today. */
    next?: Trip | null;
    onEdit: () => void;
    onRemove: () => void;
    onHandOver?: () => void;
    /** Opens this trip's route, to look at it or change it. */
    onRoute: () => void;
    /** Asks to end the trip: it leaves the driver's app. */
    onEnd: () => void;
    /** Part of an order to another driver; with the kg that are too much for the vehicle. */
    onSplit: (order: Order, tooMuch?: number) => void;
    /** What was missing at a customer goes with another driver. */
    onSendRest: (order: Order) => void;
    /** This driver takes birds from another vehicle on the road. */
    onTakeFrom: (tooMuch: number | null, order: Order | null) => void;
    /** Somebody bought from this vehicle on the way (as "New order" in the driver's app). */
    onSell: () => void;
}) {
    const { orders, pickups, transfers, load } = trip;
    const [receiving, setReceiving] = useState<TripTransfer | null>(null);
    const tooMuch =
        load.limit === null || trip.ended_at
            ? 0
            : Number((load.needs - load.limit).toFixed(2));
    // The last stops are the ones the vehicle runs out for.
    const lastOpen =
        [...orders]
            .reverse()
            .find(
                (o) =>
                    OPEN.includes(o.status) &&
                    o.items.some((i) => i.poultry_type === 'broiler'),
            ) ?? null;
    const collected = pickups.filter((p) => p.status === 'collected').length;
    const delivered = orders.filter(isDelivered).length;
    const needChecking = orders.filter(
        (o) => o.status === 'needs_confirmation',
    ).length;
    // A pickup only waits when it has no rate: with one it is on the phone already.
    const needRate = pickups.filter(
        (p) => p.status === 'pending' && p.rate === null,
    );

    return (
        <Panel>
            {/* Who drives what */}
            <header className="flex flex-wrap items-start gap-3 p-4 sm:p-5">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
                    <Truck className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                    <h2 className="truncate text-lg leading-tight font-bold">
                        {trip.driver.name}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <span className="rounded-md border bg-muted px-2 py-0.5 tracking-wide tabular-nums">
                            {trip.vehicle.plate_number}
                        </span>
                        {shiftLabel(trip) && (
                            <Pill tone="info" icon={ArrowRightLeft}>
                                {shiftLabel(trip)}
                            </Pill>
                        )}
                    </p>
                    {(previous || next) && (
                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                            {previous &&
                                t('Takes the vehicle over from :name.', {
                                    name: previous.driver.name,
                                })}
                            {previous && next && ' '}
                            {next &&
                                t('Hands it to :name after.', {
                                    name: next.driver.name,
                                })}
                        </p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        <bdi dir="ltr">{trip.driver.phone_display}</bdi>
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <TripStatusPill trip={trip} />
                    <Button
                        variant="outline"
                        size="icon"
                        asChild
                        className="size-11 rounded-xl"
                    >
                        <a
                            href={`tel:+${trip.driver.phone}`}
                            aria-label={t('Call :name', {
                                name: trip.driver.name,
                            })}
                            title={t('Call :name', { name: trip.driver.name })}
                        >
                            <Phone />
                        </a>
                    </Button>
                </div>
            </header>

            {/* Progress */}
            <div className="flex flex-wrap gap-2 px-4 sm:px-5">
                <Pill
                    tone={
                        pickups.length > 0 && collected === pickups.length
                            ? 'good'
                            : 'muted'
                    }
                    icon={PackageCheck}
                >
                    {t(':collected of :count collected', {
                        collected,
                        count: pickups.length,
                    })}
                </Pill>
                <Pill
                    tone={
                        orders.length > 0 && delivered === orders.length
                            ? 'good'
                            : 'muted'
                    }
                    icon={CheckCircle2}
                >
                    {t(':delivered of :count delivered', {
                        delivered,
                        count: orders.length,
                    })}
                </Pill>
            </div>

            {trip.note && (
                <p className="mt-3 px-4 text-sm text-muted-foreground italic sm:px-5">
                    {trip.note}
                </p>
            )}

            {/* Pickups */}
            <TaskList
                icon={Store}
                title={t('Collect from vendors')}
                empty={t('Nothing to collect yet.')}
                count={pickups.length}
            >
                {pickups.map((pickup) => (
                    <TaskRow
                        key={pickup.id}
                        title={pickup.vendor.name}
                        subtitle={
                            farmText(pickup.farm) ?? pickup.vendor.location
                        }
                        takeBack={
                            pickup.status === 'pending'
                                ? PurchasePlanController.assignItem.form(
                                      pickup.id,
                                  )
                                : null
                        }
                        pills={
                            pickup.status !== 'pending' ? (
                                <PickupStatusPill status={pickup.status} />
                            ) : pickup.sent_at !== null ? (
                                <OnPhonePill />
                            ) : (
                                <Pill tone="warning" icon={AlertTriangle}>
                                    {t('Needs a rate')}
                                </Pill>
                            )
                        }
                    >
                        <span className="inline-flex items-center gap-2 text-sm font-semibold">
                            <TypeBadge type={pickup.poultry_type} />
                            {pickup.status === 'collected' &&
                            pickup.collected_quantity !== null
                                ? t(':collected_quantity of :quantity', {
                                      collected_quantity: formatQty(
                                          pickup.poultry_type,
                                          pickup.collected_quantity,
                                      ),
                                      quantity: formatQty(
                                          pickup.poultry_type,
                                          pickup.quantity,
                                      ),
                                  })
                                : formatQtyLong(
                                      pickup.poultry_type,
                                      pickup.quantity,
                                  )}
                        </span>
                    </TaskRow>
                ))}
            </TaskList>

            {/* More to deliver than the vehicle has */}
            {tooMuch > 0.5 && (
                <div className="mt-4 grid gap-3 border-y border-status-warning/50 bg-status-warning/10 px-4 py-3.5 sm:px-5">
                    <p className="flex items-start gap-2.5 font-semibold">
                        <AlertTriangle
                            className="mt-0.5 size-5 shrink-0 text-status-warning-text"
                            aria-hidden="true"
                        />
                        {t(
                            ':needs to deliver, but the vehicle has :limit. :over is missing.',
                            {
                                needs: formatQty('broiler', load.needs),
                                limit: formatQty('broiler', load.limit),
                                over: formatQty('broiler', tooMuch),
                            },
                        )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            onClick={() => onTakeFrom(tooMuch, lastOpen)}
                            className="h-11 rounded-xl font-semibold"
                        >
                            <ArrowDownToLine />
                            {t('Take it from another vehicle')}
                        </Button>
                        {lastOpen && (
                            <Button
                                variant="outline"
                                onClick={() => onSplit(lastOpen, tooMuch)}
                                className="h-11 rounded-xl font-semibold"
                            >
                                <Split />
                                {t('Split the order of :name', {
                                    name:
                                        lastOpen.customer?.name ??
                                        lastOpen.number,
                                })}
                            </Button>
                        )}
                    </div>
                </div>
            )}

            {/* From one vehicle to another on the road */}
            {transfers.length > 0 && (
                <TaskList
                    icon={ArrowRightLeft}
                    title={t('From vehicle to vehicle')}
                    empty=""
                    count={transfers.length}
                >
                    {transfers.map((transfer) => (
                        <TransferRow
                            key={transfer.id}
                            transfer={transfer}
                            tripId={trip.id}
                            onReceive={() => setReceiving(transfer)}
                        />
                    ))}
                </TaskList>
            )}
            <ReceiveTransferDialog
                transfer={receiving}
                action={(id) => AssignmentController.receiveTransfer.form(id)}
                onClose={() => setReceiving(null)}
            />

            {/* The route: the same numbers as in the list below */}
            {orders.length > 0 && (
                <section className="mt-4 border-t px-4 pt-3.5 sm:px-5">
                    <div className="flex items-center justify-between gap-3">
                        <h3 className="flex items-center gap-2 text-sm font-bold">
                            <Route
                                className="size-4 text-muted-foreground"
                                aria-hidden="true"
                            />
                            {t('Route')}
                        </h3>
                        <Button
                            variant="outline"
                            onClick={onRoute}
                            className="h-10 rounded-xl px-3.5 font-semibold"
                        >
                            <Route />
                            {orders.some((o) => OPEN.includes(o.status))
                                ? t('Change route')
                                : t('See route')}
                        </Button>
                    </div>
                    <div className="route-ground mt-3 rounded-xl border pt-1">
                        <RouteRoad
                            compact
                            stops={tripStops(orders)}
                            truckAt={truckPlace(orders)}
                            moving={orders.some(
                                (o) => o.status === 'in_transit',
                            )}
                            label={t('Route with :count stops', {
                                count: orders.length,
                            })}
                        />
                    </div>
                </section>
            )}

            {/* Deliveries, in route order */}
            <TaskList
                icon={Users}
                title={t('Deliver to customers')}
                empty={t('No deliveries yet.')}
                count={orders.length}
            >
                {orders.map((order, index) => {
                    const open = OPEN.includes(order.status);

                    return (
                        <TaskRow
                            key={order.id}
                            number={index + 1}
                            title={order.customer?.name ?? order.number}
                            subtitle={
                                order.customer?.area ??
                                order.customer?.address ??
                                null
                            }
                            takeBack={
                                open ? OrderController.assign.form() : null
                            }
                            takeBackData={{ order_ids: [order.id] }}
                            note={<SplitNote order={order} />}
                            pills={
                                <>
                                    <SplitPill split={order.split} />
                                    <OrderStatusPill status={order.status} />
                                    {open && order.sent_at !== null && (
                                        <OnPhonePill />
                                    )}
                                    {open && (
                                        <Button
                                            variant="ghost"
                                            onClick={() => onSplit(order)}
                                            className="h-10 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground"
                                            title={t(
                                                'Give a part of it to another driver',
                                            )}
                                        >
                                            <Split />
                                            {t('Split')}
                                        </Button>
                                    )}
                                    {(order.split?.rest.length ?? 0) > 0 && (
                                        <Button
                                            variant="outline"
                                            onClick={() => onSendRest(order)}
                                            className="h-10 rounded-lg px-2.5 text-xs font-semibold"
                                        >
                                            <Split />
                                            {t('Send the rest')}
                                        </Button>
                                    )}
                                </>
                            }
                        >
                            {order.items.map((item) => (
                                <span
                                    key={item.id}
                                    className="inline-flex items-center gap-2 text-sm font-semibold"
                                >
                                    <TypeBadge type={item.poultry_type} />
                                    {isDelivered(order) &&
                                    item.delivered_quantity !== null
                                        ? t(
                                              ':delivered_quantity of :quantity',
                                              {
                                                  delivered_quantity:
                                                      formatDeliveryQty(
                                                          item.poultry_type,
                                                          item.delivered_quantity,
                                                          item.kg_per_maund,
                                                      ),
                                                  quantity: formatQty(
                                                      item.poultry_type,
                                                      item.quantity,
                                                  ),
                                              },
                                          )
                                        : formatDeliveryQty(
                                              item.poultry_type,
                                              item.quantity,
                                              item.kg_per_maund,
                                          )}
                                </span>
                            ))}
                        </TaskRow>
                    );
                })}
            </TaskList>

            {/* Hints */}
            {needChecking > 0 && (
                <div className="mt-4 px-4 sm:px-5">
                    <Hint icon={AlertTriangle}>
                        {needChecking === 1
                            ? t(
                                  '1 order needs checking before the driver gets it.',
                              )
                            : t(
                                  ':need_checking orders need checking before the driver gets them.',
                                  { need_checking: needChecking },
                              )}{' '}
                        <Link
                            href={ordersIndex.url({
                                query: { date: trip.date },
                            })}
                            className="font-semibold underline underline-offset-2"
                        >
                            {t('Open Orders')}
                        </Link>
                    </Hint>
                </div>
            )}
            {needRate.length > 0 && (
                <div className="mt-4 px-4 sm:px-5">
                    <Hint icon={AlertTriangle}>
                        {needRate.length === 1
                            ? t(
                                  '1 pickup needs a rate before the driver gets it.',
                              )
                            : t(
                                  ':count pickups need a rate before the driver gets them.',
                                  { count: needRate.length },
                              )}{' '}
                        <Link
                            href={purchasePlanIndex.url({
                                query: {
                                    date: needRate[0].plan_date ?? trip.date,
                                },
                            })}
                            className="font-semibold underline underline-offset-2"
                        >
                            {t('Open purchase plan')}
                        </Link>
                    </Hint>
                </div>
            )}

            {/* Actions */}
            <footer className="mt-4 flex flex-wrap items-center gap-2 border-t p-4 sm:p-5">
                {trip.ended_at ? (
                    <PostButton
                        action={AssignmentController.reopen.form(trip.id)}
                        variant="outline"
                        className="h-12 min-w-0 flex-1 basis-52 rounded-xl text-base font-bold"
                    >
                        <RotateCcw />
                        {t('Reopen trip')}
                    </PostButton>
                ) : (
                    <>
                        {/* Nothing to send: what is given to the driver is on the phone. */}
                        <p className="flex min-w-0 flex-1 basis-52 items-center gap-2 text-sm font-medium text-muted-foreground">
                            <Smartphone
                                className="size-4 shrink-0"
                                aria-hidden="true"
                            />
                            {t(
                                'What you give this driver shows on their phone at once.',
                            )}
                        </p>
                        <Button
                            variant="outline"
                            onClick={onEnd}
                            className="h-12 rounded-xl px-4 font-semibold"
                        >
                            <Flag />
                            {t('End trip')}
                        </Button>
                    </>
                )}
                {!trip.ended_at &&
                    trip.left.some((row) => row.quantity >= 0.01) && (
                        <Button
                            variant="outline"
                            onClick={onSell}
                            className="h-12 rounded-xl px-4 font-semibold"
                        >
                            <ShoppingBag />
                            {t('Sold on the way')}
                        </Button>
                    )}
                {!trip.ended_at && (
                    <Button
                        variant="outline"
                        onClick={() =>
                            onTakeFrom(
                                tooMuch > 0.5 ? tooMuch : null,
                                tooMuch > 0.5 ? lastOpen : null,
                            )
                        }
                        className="h-12 rounded-xl px-4 font-semibold"
                    >
                        <ArrowDownToLine />
                        {t('Take from another vehicle')}
                    </Button>
                )}
                {next && onHandOver && (
                    <Button
                        variant="outline"
                        onClick={onHandOver}
                        className="h-12 rounded-xl px-4 font-semibold"
                    >
                        <ArrowRightLeft />
                        {t('Hand to :name', { name: next.driver.name })}
                    </Button>
                )}
                <Button
                    variant="outline"
                    onClick={onEdit}
                    className="h-12 rounded-xl px-4 font-semibold"
                >
                    <Pencil />
                    {t('Change')}
                </Button>
                <Button
                    variant="outline"
                    size="icon"
                    onClick={onRemove}
                    className="size-12 rounded-xl text-destructive hover:text-destructive"
                    aria-label={t('Remove :name from this day', {
                        name: trip.driver.name,
                    })}
                    title={t('Remove')}
                >
                    <Trash2 />
                </Button>
            </footer>
        </Panel>
    );
}

function TaskList({
    icon: Icon,
    title,
    empty,
    count,
    children,
}: {
    icon: LucideIcon;
    title: string;
    empty: string;
    count: number;
    children: ReactNode;
}) {
    return (
        <section className="mt-4 border-t">
            <h3 className="flex items-center gap-2 px-4 pt-3.5 text-sm font-bold sm:px-5">
                <Icon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                />
                {title}
            </h3>
            {count === 0 ? (
                <p className="px-4 pt-1.5 text-sm text-muted-foreground sm:px-5">
                    {empty}
                </p>
            ) : (
                <ul className="mt-1.5 divide-y">{children}</ul>
            )}
        </section>
    );
}

function TaskRow({
    number,
    title,
    subtitle,
    pills,
    takeBack,
    takeBackData,
    note,
    children,
}: {
    /** Stop on the route. */
    number?: number;
    title: string;
    subtitle: string | null;
    pills: ReactNode;
    /** null once the task is collected / finished and cannot be taken back. */
    takeBack: RouteFormDefinition<'post'> | null;
    takeBackData?: { order_ids: number[] };
    /** Under the quantities: how the order is divided. */
    note?: ReactNode;
    children: ReactNode;
}) {
    return (
        <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
            {number !== undefined && (
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-blue text-xs font-extrabold text-white tabular-nums">
                    {number}
                </span>
            )}
            <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-semibold">{title}</p>
                {subtitle && (
                    <p className="truncate text-xs text-muted-foreground">
                        {subtitle}
                    </p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {children}
                </div>
                {note && <div className="mt-1.5">{note}</div>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
                {pills}
                {takeBack && (
                    <PostButton
                        action={takeBack}
                        data={takeBackData}
                        variant="ghost"
                        className="h-10 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground"
                        title={t('Take this away from the driver')}
                    >
                        <Undo2 />
                        {t('Take back')}
                    </PostButton>
                )}
            </div>
        </li>
    );
}

function Hint({
    icon: Icon,
    children,
}: {
    icon: LucideIcon;
    children: ReactNode;
}) {
    return (
        <p className="flex items-start gap-2 rounded-xl bg-status-warning/15 px-3 py-2.5 text-xs font-medium">
            <Icon
                className="mt-px size-4 shrink-0 text-status-warning-text"
                aria-hidden="true"
            />
            <span>{children}</span>
        </p>
    );
}
