import { Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    ArrowRightLeft,
    CheckCircle2,
    Clock,
    Info,
    PackageCheck,
    Pencil,
    Phone,
    Send,
    Store,
    Trash2,
    Truck,
    Undo2,
    Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import {
    OrderStatusPill,
    PickupStatusPill,
    Pill,
    PostButton,
    TypeBadge,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { RichText } from '@/components/rich-text';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { farmText, formatQty, formatQtyLong } from '@/lib/poultry';
import { shiftLabel } from '@/lib/trips';
import { index as ordersIndex } from '@/routes/orders';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
import type { Order, Pickup, Trip } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

/** A driver + vehicle for the day, with the work they were given. */
export type TripWithTasks = Trip & { orders: Order[]; pickups: Pickup[] };

const OPEN = ['needs_confirmation', 'pending', 'collected', 'in_transit'];
const SENDABLE = ['pending', 'collected', 'in_transit'];

const isDelivered = (order: Order) =>
    order.status === 'delivered' || order.status === 'partially_delivered';

export function TripCard({
    trip,
    previous,
    next,
    onEdit,
    onRemove,
    onHandOver,
}: {
    trip: TripWithTasks;
    /** The driver who has this vehicle before this one today (shared vehicle). */
    previous?: Trip | null;
    /** The driver who takes this vehicle over after this one today. */
    next?: Trip | null;
    onEdit: () => void;
    onRemove: () => void;
    onHandOver?: () => void;
}) {
    const { orders, pickups } = trip;
    const collected = pickups.filter((p) => p.status === 'collected').length;
    const delivered = orders.filter(isDelivered).length;
    const sendable = orders.filter((o) => SENDABLE.includes(o.status));
    const notSent = sendable.filter((o) => !o.sent_at).length;
    const needChecking = orders.filter(
        (o) => o.status === 'needs_confirmation',
    ).length;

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
                        <span className="truncate text-muted-foreground">
                            {trip.vehicle.name}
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
                    <TripStatusPill status={trip.status} />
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
                        pills={<PickupStatusPill status={pickup.status} />}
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

            {/* Deliveries */}
            <TaskList
                icon={Users}
                title={t('Deliver to customers')}
                empty={t('No deliveries yet.')}
                count={orders.length}
            >
                {orders.map((order) => {
                    const open = OPEN.includes(order.status);

                    return (
                        <TaskRow
                            key={order.id}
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
                            pills={
                                <>
                                    <OrderStatusPill status={order.status} />
                                    {open &&
                                        (order.sent_at ? (
                                            <Pill tone="good" icon={Send}>
                                                {t('Sent to driver')}
                                            </Pill>
                                        ) : (
                                            <Pill tone="warning" icon={Send}>
                                                {t('Not sent yet')}
                                            </Pill>
                                        ))}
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
                                                  delivered_quantity: formatQty(
                                                      item.poultry_type,
                                                      item.delivered_quantity,
                                                  ),
                                                  quantity: formatQty(
                                                      item.poultry_type,
                                                      item.quantity,
                                                  ),
                                              },
                                          )
                                        : formatQtyLong(
                                              item.poultry_type,
                                              item.quantity,
                                          )}
                                </span>
                            ))}
                        </TaskRow>
                    );
                })}
            </TaskList>

            {/* Hints */}
            {(needChecking > 0 || pickups.length > 0) && (
                <div className="mt-4 grid gap-2 px-4 sm:px-5">
                    {needChecking > 0 && (
                        <Hint icon={AlertTriangle} warning>
                            {needChecking === 1
                                ? t(
                                      '1 order needs checking before it can be sent.',
                                  )
                                : t(
                                      ':need_checking orders need checking before they can be sent.',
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
                    )}
                    {pickups.length > 0 && (
                        <Hint icon={Info}>
                            <RichText
                                text={t(
                                    'Pickups are sent to the driver from the [Purchase plan] page.',
                                )}
                                link={(label) => (
                                    <Link
                                        href={purchasePlanIndex.url({
                                            query: { date: trip.date },
                                        })}
                                        className="font-semibold underline underline-offset-2"
                                    >
                                        {label}
                                    </Link>
                                )}
                            />
                        </Hint>
                    )}
                </div>
            )}

            {/* Actions */}
            <footer className="mt-4 flex flex-wrap items-center gap-2 border-t p-4 sm:p-5">
                <PostButton
                    action={AssignmentController.send.form(trip.id)}
                    variant={
                        notSent > 0 || sendable.length === 0
                            ? 'default'
                            : 'outline'
                    }
                    disabled={sendable.length === 0}
                    className="h-12 min-w-0 flex-1 basis-52 rounded-xl text-base font-bold"
                >
                    <Send />
                    {sendable.length > 0 && notSent === 0
                        ? t('Send again')
                        : t('Send to driver app')}
                </PostButton>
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

function TripStatusPill({ status }: { status: Trip['status'] }) {
    return status === 'completed' ? (
        <Pill tone="good" icon={CheckCircle2}>
            {t('Done')}
        </Pill>
    ) : status === 'dispatched' ? (
        <Pill tone="info" icon={Send}>
            {t('Sent')}
        </Pill>
    ) : (
        <Pill tone="muted" icon={Clock}>
            {t('Planned')}
        </Pill>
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
    title,
    subtitle,
    pills,
    takeBack,
    takeBackData,
    children,
}: {
    title: string;
    subtitle: string | null;
    pills: ReactNode;
    /** null once the task is collected / finished and cannot be taken back. */
    takeBack: RouteFormDefinition<'post'> | null;
    takeBackData?: { order_ids: number[] };
    children: ReactNode;
}) {
    return (
        <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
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
    warning = false,
    children,
}: {
    icon: LucideIcon;
    warning?: boolean;
    children: ReactNode;
}) {
    return (
        <p
            className={
                warning
                    ? 'flex items-start gap-2 rounded-xl bg-status-warning/15 px-3 py-2.5 text-xs font-medium'
                    : 'flex items-start gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-xs font-medium text-muted-foreground'
            }
        >
            <Icon
                className={
                    warning
                        ? 'mt-px size-4 shrink-0 text-status-warning-text'
                        : 'mt-px size-4 shrink-0'
                }
                aria-hidden="true"
            />
            <span>{children}</span>
        </p>
    );
}
