import {
    Check,
    ChevronRight,
    Flag,
    Route,
    Store,
    Truck,
    X,
} from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, formatQtyLong, POULTRY } from '@/lib/poultry';
import { isOpenOrder } from '@/lib/trip-route';
import { cn } from '@/lib/utils';
import type { Order, Pickup } from '@/types/app';

type Stop = {
    key: string;
    kind: 'collect' | 'deliver';
    name: string;
    place: string;
    /** One line for each type: "Broiler 10 maund (400 kg)" */
    amounts: string[];
    state: 'done' | 'failed' | 'now' | 'todo';
    /** Place on the delivery route; vendors have none. */
    number?: number;
    onTheWay: boolean;
};

/** The whole trip in order: the vendors first, then the customers as the office put them. */
function routeStops(pickups: Pickup[], deliveries: Order[]): Stop[] {
    const stops = [...vendorStops(pickups), ...deliveries.map(customerStop)];
    // The stop the driver is on the way to, or else the first one still open.
    const now =
        stops.find((s) => s.onTheWay) ?? stops.find((s) => s.state === 'todo');

    return stops.map((s) => (s === now ? { ...s, state: 'now' } : s));
}

/** Where to collect: the farm the vendor named, or else the vendor's own place. */
const pickupPlace = ({ farm, vendor }: Pickup) =>
    [farm?.name, farm?.address].filter(Boolean).join(', ') ||
    (vendor.location ?? '');

/** More than one type from the same vendor and place is still one stop. */
function vendorStops(pickups: Pickup[]): Stop[] {
    const vendors = new Map<string, Pickup[]>();

    for (const pickup of pickups) {
        const key = `vendor-${pickup.vendor.id}-${pickupPlace(pickup)}`;
        vendors.set(key, [...(vendors.get(key) ?? []), pickup]);
    }

    return [...vendors].map(([key, group]) => ({
        key,
        kind: 'collect',
        name: group[0].vendor.name,
        place: pickupPlace(group[0]),
        amounts: group.map(
            (p) =>
                `${POULTRY[p.poultry_type].label} ${formatQtyLong(p.poultry_type, p.collected_quantity ?? p.quantity)}`,
        ),
        state: group.every((p) => p.status === 'collected') ? 'done' : 'todo',
        onTheWay: false,
    }));
}

function customerStop(order: Order, i: number): Stop {
    return {
        key: `order-${order.id}`,
        kind: 'deliver',
        name: order.customer?.name ?? order.number,
        place: [order.customer?.address, order.customer?.area]
            .filter(Boolean)
            .join(', '),
        amounts: order.items.map(
            (item) =>
                `${POULTRY[item.poultry_type].label} ${formatDeliveryQty(item.poultry_type, item.delivered_quantity ?? item.quantity, item.kg_per_maund)}`,
        ),
        state:
            order.status === 'failed'
                ? 'failed'
                : isOpenOrder(order)
                  ? 'todo'
                  : 'done',
        number: order.stop_number ?? i + 1,
        onTheWay: order.status === 'in_transit',
    };
}

const isDone = (stop: Stop) => stop.state === 'done' || stop.state === 'failed';

/** The button at the top of the page; it says where to go next. */
export function TripRouteCard({
    pickups,
    deliveries,
    onOpen,
}: {
    pickups: Pickup[];
    deliveries: Order[];
    onOpen: () => void;
}) {
    const stops = routeStops(pickups, deliveries);
    const now = stops.find((s) => s.state === 'now');

    return (
        <button
            type="button"
            onClick={onOpen}
            className="flex items-center gap-3 rounded-2xl bg-brand-navy px-4 py-3.5 text-start text-white transition-opacity hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
            <Route className="size-8 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
                <span className="block text-xl font-bold">
                    {t('See my route')}
                </span>
                <span className="block truncate text-base font-semibold text-white/75">
                    {stops.length === 0
                        ? t('No stops yet')
                        : now
                          ? t('Next: :name', { name: now.name })
                          : t('All stops done')}
                </span>
            </span>
            <ChevronRight
                className="size-6 shrink-0 rtl:rotate-180"
                aria-hidden="true"
            />
        </button>
    );
}

/** The pop-up: the road of this trip from the first vendor to the last customer. */
export function TripRouteDialog({
    pickups,
    deliveries,
    subtitle,
    open,
    onOpenChange,
}: {
    pickups: Pickup[];
    deliveries: Order[];
    subtitle: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const stops = routeStops(pickups, deliveries);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92svh] overflow-y-auto px-4 sm:max-w-lg sm:px-6">
                <DialogHeader>
                    <DialogTitle className="text-xl">
                        {t('My route')}
                    </DialogTitle>
                    <DialogDescription>{subtitle}</DialogDescription>
                </DialogHeader>

                {stops.length === 0 ? (
                    <p className="text-base text-muted-foreground">
                        {t('No stops yet')}
                    </p>
                ) : (
                    <>
                        <p className="text-lg font-bold">
                            {t(':done of :count stops done', {
                                done: stops.filter(isDone).length,
                                count: stops.length,
                            })}
                        </p>
                        <ol>
                            {stops.map((stop) => (
                                <StopRow key={stop.key} stop={stop} />
                            ))}
                            <li className="flex items-center gap-3">
                                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-navy text-white">
                                    <Flag
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </span>
                                <span className="text-lg font-bold">
                                    {t('Finish')}
                                </span>
                            </li>
                        </ol>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

const DOT = {
    done: 'bg-status-good text-white',
    failed: 'bg-status-critical text-white',
    now: 'bg-brand-orange text-white',
    todo: 'border-[3px] bg-card text-muted-foreground',
};

const LABEL = {
    done: 'text-status-good-text',
    failed: 'text-status-critical-text',
    now: 'text-brand-orange',
    todo: 'text-muted-foreground',
};

function StopRow({ stop }: { stop: Stop }) {
    const { state } = stop;
    const collect = stop.kind === 'collect';
    const label = {
        done: collect ? t('Collected') : t('Delivered'),
        failed: t('Not delivered'),
        now: stop.onTheWay ? t('On the way') : t('Your next stop'),
        todo: collect ? t('Collect') : t('Deliver'),
    }[state];

    return (
        <li
            className="flex gap-3"
            aria-current={state === 'now' ? 'step' : undefined}
        >
            <span className="flex flex-col items-center" aria-hidden="true">
                <span
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-full text-lg font-extrabold tabular-nums',
                        DOT[state],
                    )}
                >
                    {state === 'done' ? (
                        <Check className="size-5" />
                    ) : state === 'failed' ? (
                        <X className="size-5" />
                    ) : state === 'now' ? (
                        <Truck className="size-5 rtl:-scale-x-100" />
                    ) : collect ? (
                        <Store className="size-5" />
                    ) : (
                        stop.number
                    )}
                </span>
                <span
                    className={cn(
                        'w-2 flex-1',
                        isDone(stop) ? 'bg-status-good' : 'bg-border',
                    )}
                />
            </span>
            <div
                className={cn(
                    'mb-3.5 min-w-0 flex-1 rounded-2xl border px-4 py-3',
                    state === 'now' &&
                        'border-2 border-brand-orange bg-brand-orange/5',
                )}
            >
                <p className={cn('text-sm font-bold', LABEL[state])}>
                    {label}
                    {stop.number !== undefined &&
                        ` · ${t('Stop :number', { number: stop.number })}`}
                </p>
                <h3 className="text-lg leading-tight font-bold">{stop.name}</h3>
                {stop.place && (
                    <p className="text-base text-muted-foreground">
                        {stop.place}
                    </p>
                )}
                {stop.amounts.map((amount, i) => (
                    <p key={i} className="text-base font-semibold tabular-nums">
                        {amount}
                    </p>
                ))}
            </div>
        </li>
    );
}
