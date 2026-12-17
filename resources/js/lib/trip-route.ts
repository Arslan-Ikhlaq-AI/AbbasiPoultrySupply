import type { RoadStop } from '@/components/route/route-road';
import type { Order } from '@/types/app';

const OPEN = ['needs_confirmation', 'pending', 'collected', 'in_transit'];

export const isOpenOrder = (order: Order) => OPEN.includes(order.status);

/** A trip's orders (already in route order) as stops on the road. */
export const tripStops = (orders: Order[]): RoadStop[] =>
    orders.map((order) => ({
        id: order.id,
        title: order.customer?.name ?? order.number,
        subtitle: order.customer?.area ?? order.customer?.address ?? null,
        state:
            order.status === 'failed'
                ? 'failed'
                : isOpenOrder(order)
                  ? order.status === 'in_transit'
                      ? 'next'
                      : 'todo'
                  : 'done',
        fixed: !isOpenOrder(order),
    }));

/**
 * The same stops in the order of the usual customer route. Finished stops keep
 * their place and customers not on the route come last, as on the server.
 */
export function usualOrder(stops: RoadStop[], orders: Order[]): RoadStop[] {
    const place = new Map(
        orders.map((o) => [o.id, o.customer?.route_position ?? Infinity]),
    );
    const open = stops
        .filter((s) => !s.fixed)
        .sort((a, b) => {
            const x = place.get(a.id) ?? Infinity;
            const y = place.get(b.id) ?? Infinity;

            return x === y ? a.id - b.id : x - y;
        });

    return stops.map((s) => (s.fixed ? s : (open.shift() as RoadStop)));
}

/**
 * Where the truck is: on its way to the first stop that is not finished, or
 * at the finish (place 0 is the warehouse).
 */
export function truckPlace(orders: Order[]): number {
    const next = orders.findIndex(isOpenOrder);

    return next < 0 ? orders.length + 1 : next + 0.5;
}
