import {
    AlertTriangle,
    Clock,
    Plus,
    Store,
    UserRoundCheck,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import { OrderStatusPill, Pill, PostButton, TypeBadge } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { t } from '@/lib/i18n';
import { tripLabel } from '@/lib/trips';
import { farmText, formatQtyLong } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Order, Pickup, Trip } from '@/types/app';

/**
 * Pickups and orders for the day that no driver has yet. Tick some, choose
 * a driver, press "Give".
 */
export function UnassignedPanel({
    orders,
    pickups,
    trips,
    onAddTrip,
}: {
    orders: Order[];
    pickups: Pickup[];
    trips: Trip[];
    /** Opens "Add driver for this day"; undefined when it cannot be used. */
    onAddTrip?: () => void;
}) {
    const [orderIds, setOrderIds] = useState<number[]>([]);
    const [pickupIds, setPickupIds] = useState<number[]>([]);
    const [tripId, setTripId] = useState('');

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

    const trip =
        trips.find((t) => String(t.id) === tripId) ??
        (trips.length === 1 ? trips[0] : null);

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
                            'Tick the work for one driver, choose the driver, then press Give.',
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

                {trips.length === 0 ? (
                    <div className="ms-auto flex flex-wrap items-center gap-3">
                        <p className="text-sm font-medium text-muted-foreground">
                            {t('First add a driver for this day.')}
                        </p>
                        {onAddTrip && (
                            <Button
                                onClick={onAddTrip}
                                className="h-11 rounded-xl font-semibold"
                            >
                                <Plus />
                                {t('Add driver')}
                            </Button>
                        )}
                    </div>
                ) : (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:ms-auto sm:w-auto">
                        <Select
                            value={trip ? String(trip.id) : ''}
                            onValueChange={setTripId}
                        >
                            <SelectTrigger
                                className="h-11 min-w-0 flex-1 rounded-xl bg-card font-semibold sm:w-64 sm:flex-none"
                                aria-label={t('Give to which driver')}
                            >
                                <SelectValue placeholder={t('Give to...')} />
                            </SelectTrigger>
                            <SelectContent>
                                {trips.map((trip) => (
                                    <SelectItem
                                        key={trip.id}
                                        value={String(trip.id)}
                                        className="py-2.5"
                                    >
                                        {tripLabel(trip)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {trip ? (
                            <PostButton
                                action={AssignmentController.assign.form(
                                    trip.id,
                                )}
                                data={{
                                    order_ids: chosenOrders,
                                    pickup_ids: chosenPickups,
                                }}
                                disabled={count === 0}
                                onDone={clear}
                                className="h-11 rounded-xl font-semibold"
                            >
                                <UserRoundCheck />
                                {t('Give')}
                            </PostButton>
                        ) : (
                            <Button
                                disabled
                                className="h-11 rounded-xl font-semibold"
                            >
                                <UserRoundCheck />
                                {t('Give')}
                            </Button>
                        )}
                    </div>
                )}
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
                                        {formatQtyLong(
                                            item.poultry_type,
                                            item.quantity,
                                        )}
                                    </span>
                                ))}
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
        </Panel>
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
