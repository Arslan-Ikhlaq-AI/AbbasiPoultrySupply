import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Linking,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { api } from '../api';
import {
    dayLabel,
    dayName,
    deliveryQuantity,
    isFinished,
    pickupPlace,
    quantity,
    rupees,
    splitTexts,
    transferText,
    vehicleGapText,
} from '../format';
import { ChangeOrderForm } from '../forms/ChangeOrderForm';
import { CollectForm } from '../forms/CollectForm';
import { DeliverForm } from '../forms/DeliverForm';
import { EndTripForm, stockLeft } from '../forms/EndTripForm';
import { GuaranteeForm } from '../forms/GuaranteeForm';
import { FailForm } from '../forms/FailForm';
import { NewOrderForm } from '../forms/NewOrderForm';
import { ReceiveForm } from '../forms/ReceiveForm';
import { RouteStrip } from '../RouteStrip';
import { colors } from '../theme';
import type {
    Order,
    Pickup,
    Tasks,
    Transfer,
    TripWork,
    TypeStock,
} from '../types';
import { Button, Choices, ErrorNote, Icon, TypeBadge, useSave } from '../ui';
import { VehicleStockView } from './VehicleStock';

type OpenForm =
    | { kind: 'collect'; pickup: Pickup }
    | { kind: 'guarantee'; pickup: Pickup }
    | { kind: 'receive'; transfer: Transfer }
    | { kind: 'deliver'; order: Order }
    | { kind: 'fail'; order: Order }
    | { kind: 'change'; order: Order }
    | { kind: 'new' }
    | { kind: 'end' }
    | null;

export function TodayScreen({ onLogout }: { onLogout: () => void }) {
    const [tasks, setTasks] = useState<Tasks | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [form, setForm] = useState<OpenForm>(null);
    const [tripId, setTripId] = useState<number | null>(null);
    const [tab, setTab] = useState<'route' | 'stock'>('route');

    const load = useCallback(async () => {
        setRefreshing(true);

        try {
            setTasks((await api.tasks()).data);
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Please try again.');
        } finally {
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const trips = tasks ? openTrips(tasks) : [];
    // The chosen trip, or the first one when it was ended meanwhile.
    const work = trips.find((w) => w.trip.id === tripId) ?? trips[0] ?? null;
    const total = work
        ? work.summary.pickups_total + work.summary.deliveries_total
        : 0;
    // Before the delivery date only the vendors can be finished.
    const allDone =
        !!work &&
        !work.deliveries_later &&
        total > 0 &&
        !work.summary.transfers_to_give &&
        work.summary.pickups_done + work.summary.deliveries_done === total;

    const close = () => setForm(null);
    const saved = () => {
        close();
        void load();
    };

    return (
        <>
            <ScrollView
                contentContainerStyle={styles.body}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => void load()}
                    />
                }
            >
                <Header
                    date={work?.trip.date ?? tasks?.date ?? null}
                    work={work}
                    onRefresh={() => void load()}
                />
                {tasks && work && trips.length > 1 && (
                    <Choices
                        options={trips.map((w) => ({
                            value: String(w.trip.id),
                            label: dayName(w.trip.date, tasks.date),
                        }))}
                        value={String(work.trip.id)}
                        onChange={(id) => setTripId(Number(id))}
                    />
                )}
                <ErrorNote message={error} />

                {tasks === null && !error && (
                    <ActivityIndicator size="large" color={colors.navy} />
                )}

                {tasks && !work && (
                    <View style={[styles.card, styles.empty]}>
                        <Icon
                            name={
                                tasks.trip_ended
                                    ? 'flag-checkered'
                                    : 'truck-outline'
                            }
                            size={48}
                            color={tasks.trip_ended ? colors.good : colors.muted}
                        />
                        <Text style={styles.emptyTitle}>
                            {tasks.trip_ended
                                ? 'Trip ended. Well done!'
                                : 'No vehicle given to you today'}
                        </Text>
                        <Text style={[styles.muted, { textAlign: 'center' }]}>
                            {tasks.trip_ended
                                ? 'Your next trip shows here when the office sends it.'
                                : 'Ask the office.'}
                        </Text>
                    </View>
                )}

                {work && (
                    <>
                        <Choices
                            options={[
                                { value: 'route', label: 'Route' },
                                { value: 'stock', label: 'In the vehicle' },
                            ]}
                            value={tab}
                            onChange={setTab}
                        />

                        {allDone && (
                            <FinishCard
                                work={work}
                                onEnd={() => setForm({ kind: 'end' })}
                                onGuarantee={(pickup) =>
                                    setForm({ kind: 'guarantee', pickup })
                                }
                            />
                        )}
                    </>
                )}

                {work && tab === 'stock' && (
                    <VehicleStockView
                        stock={work.vehicle_stock ?? { types: [], steps: [] }}
                    />
                )}

                {work && tab === 'route' && (
                    <>
                        <Section number={1} title="Collect from vendors" />
                        {work.pickups.length === 0 && (
                            <Text style={styles.muted}>Nothing to collect.</Text>
                        )}
                        {work.pickups.map((pickup) => (
                            <PickupCard
                                key={pickup.id}
                                pickup={pickup}
                                onCollect={() =>
                                    setForm({ kind: 'collect', pickup })
                                }
                                onGuarantee={() =>
                                    setForm({ kind: 'guarantee', pickup })
                                }
                            />
                        ))}

                        {(work.transfers ?? []).length > 0 && (
                            <Text style={[styles.sectionTitle, { marginTop: 8 }]}>
                                From vehicle to vehicle
                            </Text>
                        )}
                        {(work.transfers ?? []).map((transfer) => (
                            <TransferCard
                                key={transfer.id}
                                transfer={transfer}
                                tripId={work.trip.id}
                                onReceive={() =>
                                    setForm({ kind: 'receive', transfer })
                                }
                            />
                        ))}

                        <Section number={2} title="Deliver to customers" />
                        {work.deliveries.length === 0 && (
                            <Text style={styles.muted}>
                                {deliveriesNote(work)}
                            </Text>
                        )}
                        {!work.deliveries_later && (
                            <Button
                                label="New order"
                                icon="plus-circle"
                                onPress={() => setForm({ kind: 'new' })}
                            />
                        )}
                        {work.deliveries.length > 0 && (
                            <RouteStrip orders={work.deliveries} />
                        )}
                        {/* Work still to do comes first, in route order. */}
                        {[...work.deliveries]
                            .sort(
                                (a, b) =>
                                    Number(isFinished(a.status)) -
                                    Number(isFinished(b.status)),
                            )
                            .map((order) => (
                                <DeliveryCard
                                    key={order.id}
                                    order={order}
                                    stock={work.vehicle_stock?.types ?? []}
                                    others={work.deliveries}
                                    onChanged={() => void load()}
                                    onDeliver={() =>
                                        setForm({ kind: 'deliver', order })
                                    }
                                    onFail={() => setForm({ kind: 'fail', order })}
                                    onChange={() =>
                                        setForm({ kind: 'change', order })
                                    }
                                />
                            ))}

                        {!allDone && total > 0 && (
                            <Text style={[styles.muted, styles.center]}>
                                When every pickup and delivery is finished, you
                                can end the trip here.
                            </Text>
                        )}
                    </>
                )}

                <View style={{ height: 16 }} />
                <Button
                    label="Log out"
                    icon="logout"
                    tone="plain"
                    onPress={onLogout}
                />
            </ScrollView>

            {form?.kind === 'collect' && (
                <CollectForm
                    pickup={form.pickup}
                    onClose={close}
                    onSaved={saved}
                />
            )}
            {form?.kind === 'guarantee' && (
                <GuaranteeForm
                    pickup={form.pickup}
                    onClose={close}
                    onSaved={saved}
                />
            )}
            {form?.kind === 'receive' && (
                <ReceiveForm
                    transfer={form.transfer}
                    onClose={close}
                    onSaved={saved}
                />
            )}
            {form?.kind === 'deliver' && (
                <DeliverForm
                    order={form.order}
                    stock={work?.vehicle_stock?.types}
                    others={work?.deliveries ?? []}
                    onClose={close}
                    onSaved={saved}
                />
            )}
            {form?.kind === 'fail' && (
                <FailForm order={form.order} onClose={close} onSaved={saved} />
            )}
            {form?.kind === 'change' && (
                <ChangeOrderForm
                    order={form.order}
                    stock={work?.vehicle_stock?.types ?? []}
                    onClose={close}
                    onSaved={saved}
                />
            )}
            {form?.kind === 'new' && work && (
                <NewOrderForm
                    tripId={work.trip.id}
                    stock={work.vehicle_stock?.types ?? []}
                    deliveries={work.deliveries}
                    onChangeOrder={(order) =>
                        setForm({ kind: 'change', order })
                    }
                    onClose={close}
                    onSaved={saved}
                />
            )}
            {form?.kind === 'end' && work && (
                <EndTripForm work={work} onClose={close} onSaved={saved} />
            )}
        </>
    );
}

/** The trips still open. A server older than the app only knows one. */
function openTrips(tasks: Tasks): TripWork[] {
    if (tasks.trips) {
        return tasks.trips;
    }

    return tasks.trip && tasks.summary
        ? [{ ...tasks, trip: tasks.trip, summary: tasks.summary }]
        : [];
}

/** Why there is nothing to deliver on the screen. */
function deliveriesNote({ deliveries_later: later }: TripWork): string {
    if (!later) {
        return 'No orders to deliver. Somebody wants to buy on the way? Press New order.';
    }

    return later.count > 0
        ? `${later.count} order(s) will show here on ${dayLabel(later.date)}.`
        : `The orders show here on ${dayLabel(later.date)}.`;
}

/** All work is done: end the trip (what is left is given back in the same step). */
function FinishCard({
    work,
    onEnd,
    onGuarantee,
}: {
    work: TripWork;
    onEnd: () => void;
    onGuarantee: (pickup: Pickup) => void;
}) {
    const guarantees = work.guarantees ?? [];
    const open = guarantees.some((p) => !p.guarantee?.finished);
    const left = stockLeft(work);
    // With a driver after this one, nothing has to be unloaded.
    const unloading = left.length > 0 && !work.next_driver;

    return (
        <View style={[styles.card, styles.finish]}>
            <View style={styles.line}>
                <Icon name="check-circle" size={28} color={colors.good} />
                <Text style={styles.finishTitle}>
                    Everything is collected and delivered.
                </Text>
            </View>
            {guarantees.map((pickup) => (
                <View key={pickup.id} style={styles.card}>
                    <Text style={styles.name}>{pickup.vendor.name}</Text>
                    <View style={styles.line}>
                        <TypeBadge type={pickup.poultry_type} />
                        <Text style={styles.muted}>
                            {`On guarantee · picked ${quantity(pickup.poultry_type, pickup.collected_quantity)}`}
                        </Text>
                    </View>
                    <Text style={styles.muted}>{guaranteeText(pickup)}</Text>
                    <Button
                        label={
                            pickup.guarantee?.finished
                                ? 'Change guarantee'
                                : 'Finish guarantee'
                        }
                        icon="shield-check"
                        tone={pickup.guarantee?.finished ? 'plain' : 'primary'}
                        onPress={() => onGuarantee(pickup)}
                    />
                </View>
            ))}
            {left.map((row) => (
                <View key={row.poultry_type} style={styles.between}>
                    <TypeBadge type={row.poultry_type} />
                    <Text style={styles.amount}>
                        {deliveryQuantity(row.poultry_type, row.on_vehicle)}
                    </Text>
                </View>
            ))}
            <Text style={styles.muted}>
                {open
                    ? 'First finish the guarantee, then end the trip. If you cannot, end the trip and the office does it.'
                    : unloading
                    ? 'This is still in the vehicle. Sell it with New order, or give it back in the warehouse and end the trip.'
                    : left.length > 0
                      ? `This stays in the vehicle for ${work.next_driver}. End the trip to hand it over.`
                      : 'The vehicle is empty. End the trip to clear it from your screen.'}
            </Text>
            <Button
                label="End trip"
                icon="flag-checkered"
                tone="good"
                onPress={onEnd}
            />
        </View>
    );
}

function Header({
    date,
    work,
    onRefresh,
}: {
    date: string | null;
    work: TripWork | null;
    onRefresh: () => void;
}) {
    const summary = work?.summary;

    return (
        <View style={styles.header}>
            <View style={styles.between}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.headerDay}>
                        {date ? dayLabel(date) : 'Today'}
                    </Text>
                    <Text style={styles.headerPlate}>
                        {work?.trip.vehicle.plate_number ?? 'My tasks'}
                    </Text>
                    {work && (
                        <Text style={styles.headerDay}>
                            {work.trip.driver.name}
                        </Text>
                    )}
                </View>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Refresh"
                    onPress={onRefresh}
                    style={styles.refresh}
                >
                    <Icon name="refresh" size={26} color={colors.white} />
                </Pressable>
            </View>
            {summary && (
                <View style={styles.counters}>
                    <Counter
                        label="Collected"
                        value={`${summary.pickups_done} / ${summary.pickups_total}`}
                    />
                    <Counter
                        label="Finished"
                        value={`${summary.deliveries_done} / ${summary.deliveries_total}`}
                    />
                    <Counter
                        label="Money"
                        value={rupees(summary.cash_collected)}
                    />
                </View>
            )}
        </View>
    );
}

function Counter({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.counter}>
            <Text style={styles.counterLabel}>{label}</Text>
            <Text style={styles.counterValue}>{value}</Text>
        </View>
    );
}

function Section({ number, title }: { number: number; title: string }) {
    return (
        <View style={styles.section}>
            <View style={styles.sectionNumber}>
                <Text style={styles.sectionNumberText}>{number}</Text>
            </View>
            <Text style={styles.sectionTitle}>{title}</Text>
        </View>
    );
}

function Place({ text }: { text: string }) {
    return text ? (
        <View style={styles.place}>
            <Icon name="map-marker-outline" color={colors.muted} size={20} />
            <Text style={styles.placeText}>{text}</Text>
        </View>
    ) : null;
}

function PickupCard({
    pickup,
    onCollect,
    onGuarantee,
}: {
    pickup: Pickup;
    onCollect: () => void;
    /** Taken on guarantee: say what was delivered and where the rest went. */
    onGuarantee: () => void;
}) {
    return (
        <View style={styles.card}>
            <Text style={styles.name}>{pickup.vendor.name}</Text>
            <Place text={pickupPlace(pickup)} />
            <View style={styles.line}>
                <TypeBadge type={pickup.poultry_type} />
                <Text style={styles.amount}>
                    {quantity(pickup.poultry_type, pickup.quantity)}
                </Text>
            </View>
            {pickup.on_guarantee && (
                <Text style={styles.muted}>
                    On guarantee: we pay only for what is delivered.
                </Text>
            )}
            {pickup.note && <Text style={styles.note}>{pickup.note}</Text>}
            {pickup.status === 'collected' ? (
                <View style={styles.done}>
                    <Icon name="check-circle" color={colors.good} />
                    <Text style={styles.doneText}>
                        Collected{' '}
                        {quantity(
                            pickup.poultry_type,
                            pickup.collected_quantity,
                        )}
                    </Text>
                </View>
            ) : null}
            {pickup.guarantee?.finished && (
                <Text style={styles.muted}>
                    {guaranteeText(pickup)}
                </Text>
            )}
            {pickup.guarantee && (
                <Button
                    label={
                        pickup.guarantee.finished
                            ? 'Change guarantee'
                            : 'Finish guarantee'
                    }
                    icon="shield-check"
                    tone={pickup.guarantee.finished ? 'plain' : 'primary'}
                    onPress={onGuarantee}
                />
            )}
            {pickup.status !== 'collected' && (
                <View style={styles.buttons}>
                    <Button
                        label="Call"
                        icon="phone"
                        tone="plain"
                        flex
                        onPress={() =>
                            void Linking.openURL(`tel:+${pickup.vendor.phone}`)
                        }
                    />
                    <Button
                        label="Collected"
                        icon="check-circle"
                        tone="good"
                        flex
                        onPress={onCollect}
                    />
                </View>
            )}
        </View>
    );
}

/** Birds to take from another vehicle, or to give to one. */
function TransferCard({
    transfer,
    tripId,
    onReceive,
}: {
    transfer: Transfer;
    tripId: number;
    onReceive: () => void;
}) {
    const taking = transfer.to.trip_id === tripId;
    const other = taking ? transfer.from : transfer.to;
    const text = transferText(transfer, tripId);

    if (transfer.status === 'done') {
        return (
            <View style={styles.done}>
                <Icon name="check-circle" color={colors.good} />
                <Text style={styles.doneText}>{text}</Text>
            </View>
        );
    }

    return (
        <View style={[styles.card, styles.transfer]}>
            <View style={styles.line}>
                <Icon
                    name={taking ? 'arrow-down-bold' : 'arrow-up-bold'}
                    size={28}
                    color={colors.navy}
                />
                <Text style={[styles.name, { flex: 1 }]}>{text}</Text>
            </View>
            <View style={styles.line}>
                <TypeBadge type={transfer.poultry_type} />
                <Text style={styles.muted}>{other.plate_number}</Text>
            </View>
            {transfer.order && (
                <Text style={styles.muted}>
                    {`For ${transfer.order.customer}, order ${transfer.order.number}`}
                </Text>
            )}
            {transfer.note && <Text style={styles.note}>{transfer.note}</Text>}
            {!taking && (
                <Text style={styles.muted}>
                    The other driver writes down how much they took. Then it
                    comes off your vehicle.
                </Text>
            )}
            <View style={styles.buttons}>
                <Button
                    label="Call"
                    icon="phone"
                    tone="plain"
                    flex
                    onPress={() => void Linking.openURL(`tel:+${other.phone}`)}
                />
                {taking && (
                    <Button
                        label="Taken"
                        icon="check-circle"
                        tone="good"
                        flex
                        onPress={onReceive}
                    />
                )}
            </View>
        </View>
    );
}

/** The order is divided over drivers, or one driver gives for another. */
function SplitNotes({ order }: { order: Order }) {
    return splitTexts(order).map(({ text, tone }) => (
        <Text
            key={text}
            style={
                tone === 'plain'
                    ? styles.muted
                    : [styles.gap, tone === 'cover' && styles.cover]
            }
        >
            {text}
        </Text>
    ));
}

/** "90 pcs delivered · 5 pcs in the warehouse · 5 pcs dead / lost" */
function guaranteeText({ poultry_type: type, guarantee }: Pickup): string {
    if (!guarantee) {
        return '';
    }

    const parts: [number | undefined, string][] = guarantee.finished
        ? [
              [guarantee.warehouse, 'in the warehouse'],
              [guarantee.died, 'dead / lost'],
              [guarantee.given_back, 'given back'],
          ]
        : [
              [guarantee.died, 'dead / lost'],
              [guarantee.left ?? guarantee.given_back, 'left'],
          ];

    return [
        `${quantity(type, guarantee.delivered ?? 0)} delivered`,
        ...parts
            .filter(([value]) => (value ?? 0) > 0)
            .map(([value, text]) => `${quantity(type, value ?? 0)} ${text}`),
    ].join(' · ');
}

function DeliveryCard({
    order,
    stock,
    others,
    onChanged,
    onDeliver,
    onFail,
    onChange,
}: {
    order: Order;
    /** What is on the vehicle now, and the stops on this trip. */
    stock: TypeStock[];
    others: Order[];
    onChanged: () => void;
    onDeliver: () => void;
    onFail: () => void;
    /** The customer wants more, less or another type. */
    onChange: () => void;
}) {
    const { busy, error, save } = useSave();
    const { customer } = order;

    if (isFinished(order.status)) {
        const failed = order.status === 'failed';

        return (
            <View style={styles.card}>
                <StopName order={order} color={failed ? colors.bad : colors.good} />
                <View
                    style={[
                        styles.done,
                        failed && { backgroundColor: colors.badSoft },
                    ]}
                >
                    <Icon
                        name={failed ? 'close-circle' : 'check-circle'}
                        color={failed ? colors.bad : colors.good}
                    />
                    <Text
                        style={[
                            styles.doneText,
                            failed && { color: colors.bad },
                        ]}
                    >
                        {failed
                            ? `Not delivered: ${order.failure_reason ?? ''}`
                            : `${order.status_label} · ${rupees(order.paid_amount)} of ${rupees(order.total_amount)} received`}
                    </Text>
                </View>
                <SplitNotes order={order} />
            </View>
        );
    }

    // A later stop opens when the ones before it are done.
    if (order.locked) {
        return (
            <View style={[styles.card, styles.locked]}>
                <View style={styles.between}>
                    <StopName order={order} color="#8b95aa" />
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Call ${customer.name}`}
                        onPress={() =>
                            void Linking.openURL(`tel:+${customer.phone}`)
                        }
                        style={styles.call}
                    >
                        <Icon name="phone" />
                    </Pressable>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Change the order of ${customer.name}`}
                        onPress={onChange}
                        style={styles.call}
                    >
                        <Icon name="pencil" />
                    </Pressable>
                    <Icon name="lock" color={colors.muted} />
                </View>
                <Text style={styles.muted}>
                    {[
                        customer.area ?? customer.address,
                        ...order.items.map((item) =>
                            deliveryQuantity(
                                item.poultry_type,
                                item.quantity,
                                item.kg_per_maund,
                            ),
                        ),
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </Text>
            </View>
        );
    }

    // Not before everything is collected: until then the vehicle is not full yet.
    const gaps = stock
        .filter((s) => s.to_collect <= 0)
        .map((s) => vehicleGapText(order, s, others))
        .filter((text) => text !== null);

    return (
        <View style={[styles.card, styles.next]}>
            <Text style={styles.nextLabel}>YOUR NEXT STOP</Text>
            <StopName order={order} color={colors.orange} />
            <Place
                text={[customer.address, customer.area]
                    .filter(Boolean)
                    .join(', ')}
            />
            {order.items.map((item) => (
                <View key={item.id} style={styles.line}>
                    <TypeBadge type={item.poultry_type} />
                    <Text style={styles.amount}>
                        {deliveryQuantity(
                                item.poultry_type,
                                item.quantity,
                                item.kg_per_maund,
                            )}
                    </Text>
                </View>
            ))}
            <SplitNotes order={order} />
            {gaps.map((text) => (
                <Text key={text} style={styles.gap}>
                    {text}
                </Text>
            ))}
            {order.estimated_amount > 0 && (
                <View style={[styles.between, styles.money]}>
                    <Text style={styles.moneyLabel}>Money to take</Text>
                    <Text style={styles.amount}>
                        {rupees(order.estimated_amount)}
                    </Text>
                </View>
            )}
            {order.note && <Text style={styles.note}>{order.note}</Text>}

            <View style={styles.buttons}>
                <Button
                    label="Call"
                    icon="phone"
                    tone="plain"
                    flex
                    onPress={() => void Linking.openURL(`tel:+${customer.phone}`)}
                />
                <Button
                    label="WhatsApp"
                    icon="whatsapp"
                    tone="plain"
                    flex
                    onPress={() =>
                        void Linking.openURL(`https://wa.me/${customer.phone}`)
                    }
                />
            </View>

            <Button
                label="Change order"
                icon="pencil"
                tone="plain"
                onPress={onChange}
            />

            {order.status === 'in_transit' ? (
                <View style={styles.onTheWay}>
                    <Icon name="truck-fast" color={colors.navy} />
                    <Text style={styles.onTheWayText}>On the way</Text>
                </View>
            ) : (
                <Button
                    label="On the way"
                    icon="truck-fast"
                    busy={busy}
                    onPress={() =>
                        void save(() => api.start(order.id), onChanged)
                    }
                />
            )}
            <View style={styles.buttons}>
                <Button
                    label="Delivered"
                    icon="check-circle"
                    tone="good"
                    flex
                    onPress={onDeliver}
                />
                <Button
                    label="Not delivered"
                    icon="close-circle"
                    tone="bad"
                    flex
                    onPress={onFail}
                />
            </View>
            <ErrorNote message={error} />
        </View>
    );
}

/** The customer with their number on the route in front. */
function StopName({ order, color }: { order: Order; color: string }) {
    return (
        <View style={styles.stopName}>
            {order.stop_number != null && (
                <View style={[styles.stopNumber, { backgroundColor: color }]}>
                    <Text style={styles.sectionNumberText}>
                        {order.stop_number}
                    </Text>
                </View>
            )}
            <Text style={[styles.name, { flexShrink: 1 }]}>
                {order.customer.name}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    transfer: { borderWidth: 2, borderColor: colors.navy },
    cover: { borderColor: colors.navy },
    gap: {
        fontSize: 16,
        fontWeight: '600',
        color: colors.text,
        borderWidth: 1,
        borderColor: colors.orange,
        borderRadius: 12,
        padding: 12,
    },
    body: {
        padding: 16,
        gap: 14,
        width: '100%',
        maxWidth: 560,
        alignSelf: 'center',
    },
    between: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    header: {
        backgroundColor: colors.navy,
        borderRadius: 18,
        padding: 18,
        gap: 14,
        borderBottomWidth: 4,
        borderBottomColor: colors.orange,
    },
    headerDay: { color: '#c9d4ec', fontSize: 15, fontWeight: '600' },
    headerPlate: { color: colors.white, fontSize: 30, fontWeight: '800' },
    refresh: {
        padding: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.14)',
    },
    counters: { flexDirection: 'row', gap: 8 },
    counter: {
        flex: 1,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderRadius: 12,
        padding: 10,
    },
    counterLabel: { color: '#c9d4ec', fontSize: 13, fontWeight: '600' },
    counterValue: { color: colors.white, fontSize: 18, fontWeight: '800' },
    section: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginTop: 8,
    },
    sectionNumber: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: colors.orange,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sectionNumberText: { color: colors.white, fontSize: 17, fontWeight: '800' },
    sectionTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
    card: {
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 16,
        gap: 12,
    },
    next: { borderWidth: 2, borderColor: colors.orange },
    nextLabel: { fontSize: 13, fontWeight: '800', color: colors.orange },
    locked: { backgroundColor: '#f8f9fc', paddingVertical: 12, gap: 6 },
    call: {
        padding: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
    },
    stopName: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    stopNumber: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
    },
    empty: { alignItems: 'center', paddingVertical: 36 },
    emptyTitle: {
        fontSize: 20,
        fontWeight: '800',
        color: colors.text,
        textAlign: 'center',
    },
    muted: { fontSize: 16, color: colors.muted },
    center: { textAlign: 'center', marginTop: 8 },
    finish: {
        borderWidth: 2,
        borderColor: colors.good,
        backgroundColor: colors.goodSoft,
    },
    finishTitle: {
        flex: 1,
        fontSize: 19,
        fontWeight: '800',
        color: colors.good,
    },
    name: { fontSize: 20, fontWeight: '800', color: colors.text },
    place: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: -6 },
    placeText: { flex: 1, fontSize: 16, color: colors.muted },
    line: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
    },
    amount: { fontSize: 21, fontWeight: '800', color: colors.text },
    note: { fontSize: 16, fontStyle: 'italic', color: colors.muted },
    money: { backgroundColor: colors.background, borderRadius: 12, padding: 12 },
    moneyLabel: { fontSize: 16, fontWeight: '600', color: colors.muted },
    buttons: { flexDirection: 'row', gap: 10 },
    done: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: colors.goodSoft,
        borderRadius: 12,
        padding: 12,
    },
    doneText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.good },
    onTheWay: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
        padding: 10,
    },
    onTheWayText: { fontSize: 17, fontWeight: '700', color: colors.navy },
});
