import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
    deliveryQuantity,
    isFinished,
    pickupPlace,
    quantity,
    typeLabel,
} from '../format';
import { colors } from '../theme';
import type { Order, Pickup, TripWork } from '../types';
import { Icon, Sheet } from '../ui';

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
function tripStops({ pickups, deliveries }: TripWork): Stop[] {
    const stops = [...vendorStops(pickups), ...deliveries.map(customerStop)];
    // The stop the driver is on the way to, or else the first one still open.
    const now =
        stops.find((s) => s.onTheWay) ?? stops.find((s) => s.state === 'todo');

    return stops.map((s) => (s === now ? { ...s, state: 'now' } : s));
}

/** More than one type from the same vendor and place is still one stop. */
function vendorStops(pickups: Pickup[]): Stop[] {
    const vendors = new Map<string, Pickup[]>();

    for (const pickup of pickups) {
        const key = `${pickup.vendor.name}|${pickup.vendor.phone}|${pickupPlace(pickup)}`;
        vendors.set(key, [...(vendors.get(key) ?? []), pickup]);
    }

    return [...vendors].map(([key, group]) => ({
        key,
        kind: 'collect',
        name: group[0].vendor.name,
        place: pickupPlace(group[0]),
        amounts: group.map(
            (p) =>
                `${typeLabel(p.poultry_type)} ${quantity(p.poultry_type, p.collected_quantity ?? p.quantity)}`,
        ),
        state: group.every((p) => p.status === 'collected') ? 'done' : 'todo',
        onTheWay: false,
    }));
}

function customerStop(order: Order, i: number): Stop {
    return {
        key: `order-${order.id}`,
        kind: 'deliver',
        name: order.customer.name,
        place: [order.customer.address, order.customer.area]
            .filter(Boolean)
            .join(', '),
        amounts: order.items.map(
            (item) =>
                `${typeLabel(item.poultry_type)} ${deliveryQuantity(item.poultry_type, item.delivered_quantity ?? item.quantity, item.kg_per_maund)}`,
        ),
        state:
            order.status === 'failed'
                ? 'failed'
                : isFinished(order.status)
                  ? 'done'
                  : 'todo',
        number: order.stop_number ?? i + 1,
        onTheWay: order.status === 'in_transit',
    };
}

const isDone = (stop: Stop) => stop.state === 'done' || stop.state === 'failed';

const progress = (stops: Stop[]) =>
    `${stops.filter(isDone).length} of ${stops.length} stops done`;

/** The button at the top of the screen; it says where to go next. */
export function TripRouteCard({
    work,
    onOpen,
}: {
    work: TripWork;
    onOpen: () => void;
}) {
    const stops = tripStops(work);
    const now = stops.find((s) => s.state === 'now');

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel="See my route"
            onPress={onOpen}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
        >
            <Icon name="map-marker-path" size={32} color={colors.white} />
            <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>See my route</Text>
                <Text style={styles.cardText} numberOfLines={1}>
                    {stops.length === 0
                        ? 'No stops yet'
                        : now
                          ? `Next: ${now.name}`
                          : 'All stops done'}
                </Text>
            </View>
            <Icon name="chevron-right" size={28} color={colors.white} />
        </Pressable>
    );
}

/** The pop-up: the road of this trip from the first vendor to the last customer. */
export function TripRouteSheet({
    work,
    day,
    onClose,
}: {
    work: TripWork;
    /** "Today", "Tomorrow", or a date. */
    day: string;
    onClose: () => void;
}) {
    const stops = tripStops(work);

    return (
        <Sheet
            title="My route"
            subtitle={`${day} · ${work.trip.vehicle.plate_number}`}
            onClose={onClose}
        >
            {stops.length === 0 ? (
                <Text style={styles.muted}>No stops on this trip yet.</Text>
            ) : (
                <>
                    <Text style={styles.progress}>{progress(stops)}</Text>
                    <View>
                        {stops.map((stop) => (
                            <StopRow key={stop.key} stop={stop} />
                        ))}
                        <View style={styles.row}>
                            <View style={[styles.dot, styles.finish]}>
                                <Icon name="flag-checkered" color={colors.white} />
                            </View>
                            <Text style={[styles.name, styles.finishText]}>
                                Finish
                            </Text>
                        </View>
                    </View>
                </>
            )}
        </Sheet>
    );
}

function StopRow({ stop }: { stop: Stop }) {
    const { state } = stop;
    const color = {
        done: colors.good,
        failed: colors.bad,
        now: colors.orange,
        todo: colors.card,
    }[state];
    const collect = stop.kind === 'collect';
    const label = {
        done: collect ? 'Collected' : 'Delivered',
        failed: 'Not delivered',
        now: stop.onTheWay ? 'On the way' : 'Your next stop',
        todo: collect ? 'Collect' : 'Deliver',
    }[state];

    return (
        <View style={styles.row}>
            <View style={styles.track}>
                <View
                    style={[
                        styles.dot,
                        {
                            backgroundColor: color,
                            borderColor: state === 'todo' ? '#b9c3d8' : color,
                        },
                    ]}
                >
                    {state === 'done' || state === 'failed' ? (
                        <Icon
                            name={state === 'done' ? 'check' : 'close'}
                            color={colors.white}
                        />
                    ) : state === 'now' ? (
                        <Icon name="truck" color={colors.white} />
                    ) : collect ? (
                        <Icon name="store" color={colors.muted} />
                    ) : (
                        <Text style={styles.number}>{stop.number}</Text>
                    )}
                </View>
                <View style={[styles.road, isDone(stop) && styles.roadDone]} />
            </View>
            <View style={[styles.stop, state === 'now' && styles.stopNow]}>
                <Text
                    style={[
                        styles.label,
                        state !== 'todo' && {
                            color: state === 'now' ? '#b84f00' : color,
                        },
                    ]}
                >
                    {label}
                    {stop.number != null && ` · Stop ${stop.number}`}
                </Text>
                <Text style={styles.name}>{stop.name}</Text>
                {stop.place !== '' && (
                    <Text style={styles.muted}>{stop.place}</Text>
                )}
                {stop.amounts.map((amount, i) => (
                    <Text key={i} style={styles.amount}>
                        {amount}
                    </Text>
                ))}
            </View>
        </View>
    );
}

const DOT = 44;

const styles = StyleSheet.create({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 72,
        backgroundColor: colors.navy,
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    cardTitle: { fontSize: 20, fontWeight: '800', color: colors.white },
    cardText: { fontSize: 16, fontWeight: '600', color: '#c9d4ec' },
    progress: { fontSize: 18, fontWeight: '800', color: colors.text },
    muted: { fontSize: 16, color: colors.muted },
    row: { flexDirection: 'row', gap: 12 },
    track: { alignItems: 'center', width: DOT },
    dot: {
        width: DOT,
        height: DOT,
        borderRadius: DOT / 2,
        borderWidth: 3,
        alignItems: 'center',
        justifyContent: 'center',
    },
    number: { fontSize: 18, fontWeight: '800', color: colors.muted },
    road: { flex: 1, width: 8, backgroundColor: '#d5dbe8' },
    roadDone: { backgroundColor: colors.good },
    finish: { backgroundColor: colors.navy, borderColor: colors.navy },
    finishText: { alignSelf: 'center' },
    stop: {
        flex: 1,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 12,
        marginBottom: 14,
        gap: 3,
    },
    stopNow: {
        borderWidth: 2,
        borderColor: colors.orange,
        backgroundColor: '#fff7f0',
    },
    label: { fontSize: 14, fontWeight: '700', color: colors.muted },
    name: { fontSize: 19, fontWeight: '800', color: colors.text },
    amount: { fontSize: 16, fontWeight: '600', color: colors.text },
});
