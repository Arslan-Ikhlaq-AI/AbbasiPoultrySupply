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
import { dayLabel, isFinished, quantity, rupees } from '../format';
import { CollectForm } from '../forms/CollectForm';
import { DeliverForm } from '../forms/DeliverForm';
import { FailForm } from '../forms/FailForm';
import { ReturnForm } from '../forms/ReturnForm';
import { colors } from '../theme';
import type { Order, Pickup, Tasks } from '../types';
import { Button, ErrorNote, Icon, TypeBadge, useSave } from '../ui';

type OpenForm =
    | { kind: 'collect'; pickup: Pickup }
    | { kind: 'deliver'; order: Order }
    | { kind: 'fail'; order: Order }
    | { kind: 'return' }
    | null;

export function TodayScreen({ onLogout }: { onLogout: () => void }) {
    const [tasks, setTasks] = useState<Tasks | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [form, setForm] = useState<OpenForm>(null);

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
                <Header tasks={tasks} onRefresh={() => void load()} />
                <ErrorNote message={error} />

                {tasks === null && !error && (
                    <ActivityIndicator size="large" color={colors.navy} />
                )}

                {tasks && !tasks.trip && (
                    <View style={[styles.card, styles.empty]}>
                        <Icon name="truck-outline" size={48} color={colors.muted} />
                        <Text style={styles.emptyTitle}>
                            No vehicle given to you today
                        </Text>
                        <Text style={styles.muted}>Ask the office.</Text>
                    </View>
                )}

                {tasks?.trip && (
                    <>
                        <Section number={1} title="Collect from vendors" />
                        {tasks.pickups.length === 0 && (
                            <Text style={styles.muted}>Nothing to collect.</Text>
                        )}
                        {tasks.pickups.map((pickup) => (
                            <PickupCard
                                key={pickup.id}
                                pickup={pickup}
                                onCollect={() =>
                                    setForm({ kind: 'collect', pickup })
                                }
                            />
                        ))}

                        <Section number={2} title="Deliver to customers" />
                        {tasks.deliveries.length === 0 && (
                            <Text style={styles.muted}>Nothing to deliver.</Text>
                        )}
                        {/* Work still to do comes first. */}
                        {[...tasks.deliveries]
                            .sort(
                                (a, b) =>
                                    Number(isFinished(a.status)) -
                                    Number(isFinished(b.status)),
                            )
                            .map((order) => (
                                <DeliveryCard
                                    key={order.id}
                                    order={order}
                                    onChanged={() => void load()}
                                    onDeliver={() =>
                                        setForm({ kind: 'deliver', order })
                                    }
                                    onFail={() => setForm({ kind: 'fail', order })}
                                />
                            ))}

                        <Section number={3} title="Bring back unsold stock" />
                        <Button
                            label="Bring back stock"
                            icon="keyboard-return"
                            tone="plain"
                            onPress={() => setForm({ kind: 'return' })}
                        />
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
            {form?.kind === 'deliver' && (
                <DeliverForm order={form.order} onClose={close} onSaved={saved} />
            )}
            {form?.kind === 'fail' && (
                <FailForm order={form.order} onClose={close} onSaved={saved} />
            )}
            {form?.kind === 'return' && (
                <ReturnForm onClose={close} onSaved={saved} />
            )}
        </>
    );
}

function Header({
    tasks,
    onRefresh,
}: {
    tasks: Tasks | null;
    onRefresh: () => void;
}) {
    const summary = tasks?.summary;

    return (
        <View style={styles.header}>
            <View style={styles.between}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.headerDay}>
                        {tasks ? dayLabel(tasks.date) : 'Today'}
                    </Text>
                    <Text style={styles.headerPlate}>
                        {tasks?.trip?.vehicle.plate_number ?? 'My tasks'}
                    </Text>
                    {tasks?.trip && (
                        <Text style={styles.headerDay}>
                            {tasks.trip.driver.name}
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
}: {
    pickup: Pickup;
    onCollect: () => void;
}) {
    return (
        <View style={styles.card}>
            <Text style={styles.name}>{pickup.vendor.name}</Text>
            <Place text={pickup.vendor.location ?? ''} />
            <View style={styles.line}>
                <TypeBadge type={pickup.poultry_type} />
                <Text style={styles.amount}>
                    {quantity(pickup.poultry_type, pickup.quantity)}
                </Text>
            </View>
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
            ) : (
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

function DeliveryCard({
    order,
    onChanged,
    onDeliver,
    onFail,
}: {
    order: Order;
    onChanged: () => void;
    onDeliver: () => void;
    onFail: () => void;
}) {
    const { busy, error, save } = useSave();
    const { customer } = order;

    if (isFinished(order.status)) {
        const failed = order.status === 'failed';

        return (
            <View style={styles.card}>
                <Text style={styles.name}>{customer.name}</Text>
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
            </View>
        );
    }

    return (
        <View style={styles.card}>
            <Text style={styles.name}>{customer.name}</Text>
            <Place
                text={[customer.address, customer.area]
                    .filter(Boolean)
                    .join(', ')}
            />
            {order.items.map((item) => (
                <View key={item.id} style={styles.line}>
                    <TypeBadge type={item.poultry_type} />
                    <Text style={styles.amount}>
                        {quantity(item.poultry_type, item.quantity)}
                    </Text>
                </View>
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

const styles = StyleSheet.create({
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
    empty: { alignItems: 'center', paddingVertical: 36 },
    emptyTitle: {
        fontSize: 20,
        fontWeight: '800',
        color: colors.text,
        textAlign: 'center',
    },
    muted: { fontSize: 16, color: colors.muted },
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
