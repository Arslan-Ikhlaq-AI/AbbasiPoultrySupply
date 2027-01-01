import {
    AlertTriangle,
    Clock,
    Scale,
    Store,
    UserRoundCheck,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import { FormDialog, OrderStatusPill, Pill, TypeBadge } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { GiveTo, useGiveTo } from '@/components/fleet/give-to';
import { SplitPill } from '@/components/orders/split-note';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { t } from '@/lib/i18n';
import { farmText, formatDeliveryQty, formatQtyLong } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type {
    FleetDriver,
    FleetVehicle,
    Order,
    Pickup,
    Trip,
} from '@/types/app';

/** Who got the work: their trip, or the driver a new trip was made for. */
export type GivenTo = { tripId?: number; driverId?: number };

/**
 * Pickups and orders for the day that no driver has yet. Tick some, then give
 * them to a driver or a trip.
 */
export function UnassignedPanel({
    orders,
    pickups,
    trips,
    drivers,
    vehicles,
    date,
    today,
    onGiven,
    onShare,
}: {
    orders: Order[];
    pickups: Pickup[];
    /** The trips of this day, and those made on it that deliver later. */
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    date: string;
    today: string;
    /** Orders were given away: time to look at the route of that trip. */
    onGiven?: (target: GivenTo) => void;
    /** Opens "Share the orders": over the trips, by what each vehicle can bring. */
    onShare?: () => void;
}) {
    const [orderIds, setOrderIds] = useState<number[]>([]);
    const [pickupIds, setPickupIds] = useState<number[]>([]);
    // The pop-up starts empty every time it opens.
    const [giving, setGiving] = useState({ open: false, turn: 0 });

    // Orders made before the day's selling rate was set cannot go to a driver yet.
    const ready = orders.filter((o) => !o.rate_pending);

    // Ignore ticks for rows that have since been given away.
    const chosenOrders = orderIds.filter((id) =>
        ready.some((o) => o.id === id),
    );
    const chosenPickups = pickupIds.filter((id) =>
        pickups.some((p) => p.id === id),
    );
    const count = chosenOrders.length + chosenPickups.length;
    const total = ready.length + pickups.length;

    const toggle = (ids: number[], id: number) =>
        ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];

    const clear = () => {
        setOrderIds([]);
        setPickupIds([]);
    };

    return (
        <Panel className="border-status-warning/60">
            <header className="flex items-start gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-status-warning/20 text-status-warning-text">
                    <AlertTriangle className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-base font-bold">
                        {t('Not given to anyone yet')}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                        {t(
                            'Tick the work, then give it to a driver or a trip.',
                        )}
                    </p>
                </div>
            </header>

            {/* Select all + "Give to..." */}
            <div className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-muted/60 p-3 sm:mx-6">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold">
                    <Checkbox
                        checked={total > 0 && count === total}
                        onCheckedChange={(checked) => {
                            setOrderIds(checked ? ready.map((o) => o.id) : []);
                            setPickupIds(
                                checked ? pickups.map((p) => p.id) : [],
                            );
                        }}
                        className="size-5"
                    />
                    {count > 0
                        ? t(':count selected', { count })
                        : t('Select all')}
                </label>

                {onShare && ready.length > 0 && (
                    <Button
                        variant="outline"
                        onClick={onShare}
                        className="ms-auto h-11 rounded-xl px-5 font-semibold"
                    >
                        <Scale />
                        {t('Share over the trips')}
                    </Button>
                )}

                <Button
                    disabled={count === 0}
                    onClick={() =>
                        setGiving((g) => ({ open: true, turn: g.turn + 1 }))
                    }
                    className={cn(
                        'h-11 rounded-xl px-5 font-semibold',
                        !(onShare && ready.length > 0) && 'ms-auto',
                    )}
                >
                    <UserRoundCheck />
                    {t('Give to driver or trip')}
                </Button>
            </div>

            <div className="mt-4 grid grid-cols-1 border-t lg:grid-cols-2 lg:divide-x">
                {pickups.length > 0 && (
                    <Group
                        icon={Store}
                        title={t('Collect from vendors')}
                        count={pickups.length}
                    >
                        {pickups.map((pickup) => (
                            <Row
                                key={pickup.id}
                                checked={chosenPickups.includes(pickup.id)}
                                onToggle={() =>
                                    setPickupIds((ids) =>
                                        toggle(ids, pickup.id),
                                    )
                                }
                                title={pickup.vendor.name}
                                subtitle={
                                    farmText(pickup.farm) ??
                                    pickup.vendor.location
                                }
                            >
                                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                                    <TypeBadge type={pickup.poultry_type} />
                                    {formatQtyLong(
                                        pickup.poultry_type,
                                        pickup.quantity,
                                    )}
                                </span>
                            </Row>
                        ))}
                    </Group>
                )}

                {orders.length > 0 && (
                    <Group
                        icon={Users}
                        title={t('Deliver to customers')}
                        count={orders.length}
                    >
                        {orders.map((order) => (
                            <Row
                                key={order.id}
                                disabled={order.rate_pending}
                                checked={chosenOrders.includes(order.id)}
                                onToggle={() =>
                                    setOrderIds((ids) => toggle(ids, order.id))
                                }
                                title={order.customer?.name ?? order.number}
                                subtitle={
                                    order.customer?.area ??
                                    order.customer?.address ??
                                    null
                                }
                            >
                                {order.items.map((item) => (
                                    <span
                                        key={item.id}
                                        className="inline-flex items-center gap-2 text-sm font-semibold"
                                    >
                                        <TypeBadge type={item.poultry_type} />
                                        {formatDeliveryQty(
                                            item.poultry_type,
                                            item.quantity,
                                            item.kg_per_maund,
                                        )}
                                    </span>
                                ))}
                                <SplitPill split={order.split} />
                                {order.status === 'needs_confirmation' && (
                                    <OrderStatusPill status={order.status} />
                                )}
                                {order.rate_pending && (
                                    <Pill tone="critical" icon={Clock}>
                                        {t('Set the day’s rate first')}
                                    </Pill>
                                )}
                            </Row>
                        ))}
                    </Group>
                )}
            </div>

            <GiveDialog
                key={giving.turn}
                open={giving.open}
                onOpenChange={(open) => setGiving((g) => ({ ...g, open }))}
                orderIds={chosenOrders}
                pickupIds={chosenPickups}
                trips={
                    // Vendors can be collected for a later delivery day too.
                    chosenOrders.length > 0
                        ? trips.filter((trip) => trip.date === date)
                        : trips
                }
                drivers={drivers}
                vehicles={vehicles}
                date={date}
                today={today}
                onGiven={(target) => {
                    clear();

                    if (chosenOrders.length > 0) {
                        onGiven?.(target);
                    }
                }}
            />
        </Panel>
    );
}

function GiveDialog({
    open,
    onOpenChange,
    orderIds,
    pickupIds,
    trips,
    drivers,
    vehicles,
    date,
    today,
    onGiven,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    orderIds: number[];
    pickupIds: number[];
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    date: string;
    today: string;
    onGiven: (target: GivenTo) => void;
}) {
    const state = useGiveTo({ trips, drivers, date });
    const { trip, driver, ready } = state.target;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Give the work to')}
            description={t(':orders order(s) and :pickups pickup(s).', {
                orders: orderIds.length,
                pickups: pickupIds.length,
            })}
            action={AssignmentController.give.form()}
            submitLabel={t('Give')}
            canSubmit={ready}
            onSaved={() => {
                onOpenChange(false);
                onGiven({ tripId: trip?.id, driverId: driver?.id });
            }}
        >
            {(errors) => (
                <>
                    <input type="hidden" name="date" value={date} />
                    {orderIds.map((id, i) => (
                        <input
                            key={`order-${id}`}
                            type="hidden"
                            name={`order_ids[${i}]`}
                            value={id}
                        />
                    ))}
                    {pickupIds.map((id, i) => (
                        <input
                            key={`pickup-${id}`}
                            type="hidden"
                            name={`pickup_ids[${i}]`}
                            value={id}
                        />
                    ))}
                    <GiveTo
                        state={state}
                        trips={trips}
                        drivers={drivers}
                        vehicles={vehicles}
                        date={date}
                        today={today}
                        errors={errors}
                    />
                </>
            )}
        </FormDialog>
    );
}

function Group({
    icon: Icon,
    title,
    count,
    children,
}: {
    icon: LucideIcon;
    title: string;
    count: number;
    children: ReactNode;
}) {
    return (
        <section className="min-w-0 border-b last:border-b-0 lg:border-b-0">
            <h3 className="flex items-center gap-2 px-4 pt-4 text-sm font-bold sm:px-6">
                <Icon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                />
                {title}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground tabular-nums">
                    {count}
                </span>
            </h3>
            <ul className="mt-2 divide-y">{children}</ul>
        </section>
    );
}

function Row({
    checked,
    disabled = false,
    onToggle,
    title,
    subtitle,
    children,
}: {
    checked: boolean;
    /** Shown but cannot be ticked (e.g. waiting for the day's rate). */
    disabled?: boolean;
    onToggle: () => void;
    title: string;
    subtitle: string | null;
    children: ReactNode;
}) {
    return (
        <li>
            <label
                className={cn(
                    'flex items-start gap-3 px-4 py-3.5 transition-colors sm:px-6',
                    disabled
                        ? 'cursor-not-allowed bg-status-critical/[0.05]'
                        : 'cursor-pointer hover:bg-muted/50',
                )}
            >
                <Checkbox
                    checked={checked && !disabled}
                    disabled={disabled}
                    onCheckedChange={onToggle}
                    className="mt-0.5 size-5"
                />
                <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{title}</span>
                    {subtitle && (
                        <span className="block truncate text-xs text-muted-foreground">
                            {subtitle}
                        </span>
                    )}
                    <span className="mt-1.5 flex flex-wrap items-center gap-2">
                        {children}
                    </span>
                </span>
            </label>
        </li>
    );
}
