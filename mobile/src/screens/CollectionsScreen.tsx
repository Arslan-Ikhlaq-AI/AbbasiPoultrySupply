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
import { addDays, dayLabel, isoDate, rupees } from '../format';
import { PaymentForm } from '../forms/PaymentForm';
import { colors } from '../theme';
import type {
    CollectionCustomer,
    CollectionDay,
    CollectionOrder,
} from '../types';
import { Button, ErrorNote, Icon } from '../ui';

/*
| The Munshi's screen. Day 1 the drivers deliver and take what customers pay
| at the door; day 2 the Munshi opens day 1 (yesterday) and collects the rest.
| Below the day: every other customer who still owes.
*/
export function CollectionsScreen({ onLogout }: { onLogout: () => void }) {
    const today = isoDate(new Date());
    const [date, setDate] = useState(() => addDays(today, -1));
    const [data, setData] = useState<CollectionDay | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    // Who is paying, and the one order they pay (none: towards the total).
    const [paying, setPaying] = useState<{
        row: CollectionCustomer;
        order?: CollectionOrder;
    } | null>(null);

    const load = useCallback(async () => {
        setRefreshing(true);

        try {
            setData(await api.collections(date));
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Please try again.');
        } finally {
            setRefreshing(false);
        }
    }, [date]);

    useEffect(() => {
        setData(null);
        void load();
    }, [load]);

    const saved = (message: string) => {
        setPaying(null);
        setDone(message);
        void load();
    };

    const day = data?.date === date ? data : null;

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
                <View style={styles.header}>
                    <View style={styles.between}>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.headerSmall}>
                                Collection · deliveries of
                            </Text>
                            <Text style={styles.headerTitle}>
                                {date === addDays(today, -1)
                                    ? 'Yesterday'
                                    : date === today
                                      ? 'Today'
                                      : dayLabel(date)}
                            </Text>
                            <Text style={styles.headerSmall}>
                                {dayLabel(date)}
                            </Text>
                        </View>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Refresh"
                            onPress={() => void load()}
                            style={styles.headerButton}
                        >
                            <Icon name="refresh" size={26} color={colors.white} />
                        </Pressable>
                    </View>
                    <View style={styles.dayButtons}>
                        <DayButton
                            icon="chevron-left"
                            label="Day before"
                            onPress={() => setDate(addDays(date, -1))}
                        />
                        <DayButton
                            label="Today"
                            disabled={date === today}
                            onPress={() => setDate(today)}
                        />
                        <DayButton
                            icon="chevron-right"
                            label="Next day"
                            disabled={date >= today}
                            onPress={() => setDate(addDays(date, 1))}
                        />
                    </View>
                    {day && (
                        <View style={styles.counters}>
                            <Counter
                                label="Done"
                                value={`${day.totals.customers_closed} / ${day.totals.customers}`}
                            />
                            <Counter
                                label="Day receivable"
                                value={rupees(day.totals.day_outstanding)}
                            />
                            <Counter
                                label="Got today"
                                value={rupees(day.totals.collected_today)}
                            />
                        </View>
                    )}
                </View>

                {done && (
                    <View style={styles.done}>
                        <Icon name="check-circle" color={colors.good} />
                        <Text style={styles.doneText}>{done}</Text>
                    </View>
                )}
                <ErrorNote message={error} />

                {!day && !error && (
                    <ActivityIndicator size="large" color={colors.navy} />
                )}

                {day && (
                    <>
                        <Text style={styles.section}>
                            Delivered on this day ({day.delivered.length})
                        </Text>
                        {day.delivered.length === 0 && (
                            <Text style={styles.muted}>
                                No deliveries on this day.
                            </Text>
                        )}
                        {day.delivered.map((row) => (
                            <CustomerCard
                                key={row.customer.id}
                                row={row}
                                onPay={(order) => {
                                    setDone(null);
                                    setPaying({ row, order });
                                }}
                            />
                        ))}

                        {day.others.length > 0 && (
                            <Text style={styles.section}>
                                Other receivables ({day.others.length})
                            </Text>
                        )}
                        {day.others.map((row) => (
                            <CustomerCard
                                key={row.customer.id}
                                row={row}
                                onPay={(order) => {
                                    setDone(null);
                                    setPaying({ row, order });
                                }}
                            />
                        ))}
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

            {paying && (
                <PaymentForm
                    row={paying.row}
                    order={paying.order}
                    onClose={() => setPaying(null)}
                    onSaved={saved}
                />
            )}
        </>
    );
}

function DayButton({
    icon,
    label,
    disabled = false,
    onPress,
}: {
    icon?: 'chevron-left' | 'chevron-right';
    label: string;
    disabled?: boolean;
    onPress: () => void;
}) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={disabled}
            onPress={onPress}
            style={[styles.dayButton, disabled && { opacity: 0.35 }]}
        >
            {icon === 'chevron-left' && (
                <Icon name={icon} color={colors.white} />
            )}
            <Text style={styles.dayButtonText}>{label}</Text>
            {icon === 'chevron-right' && (
                <Icon name={icon} color={colors.white} />
            )}
        </Pressable>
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

const STATUS: Record<
    NonNullable<CollectionCustomer['day']>['status'],
    { label: string; good: boolean }
> = {
    paid_to_driver: { label: 'Paid to driver', good: true },
    closed: { label: 'Collected', good: true },
    partial: { label: 'Part paid', good: false },
    unpaid: { label: 'Not paid', good: false },
};

function CustomerCard({
    row,
    onPay,
}: {
    row: CollectionCustomer;
    /** With an order: pay that order; without: towards the total. */
    onPay: (order?: CollectionOrder) => void;
}) {
    const { customer } = row;
    const status = row.day ? STATUS[row.day.status] : null;
    const owes = row.balance > 0;
    const place = [customer.address, customer.area].filter(Boolean).join(', ');

    return (
        <View style={styles.card}>
            <View style={styles.between}>
                <Text style={[styles.name, { flex: 1 }]}>{customer.name}</Text>
                {status && (
                    <Text
                        style={[
                            styles.pill,
                            status.good ? styles.pillGood : styles.pillBad,
                        ]}
                    >
                        {status.label}
                    </Text>
                )}
            </View>
            {place !== '' && <Text style={styles.muted}>{place}</Text>}

            {row.orders?.map((order) => (
                <View key={order.id} style={styles.order}>
                    <View style={styles.between}>
                        <Text style={styles.orderTitle}>
                            Order {order.number}
                            {order.driver ? ` · ${order.driver}` : ''}
                        </Text>
                        <Text style={styles.orderTitle}>
                            {rupees(order.total)}
                        </Text>
                    </View>
                    {order.paid_driver > 0 && (
                        <Line label="Paid to driver" value={order.paid_driver} />
                    )}
                    {order.paid_office > 0 && (
                        <Line label="Collected" value={order.paid_office} />
                    )}
                    {order.waiting > 0 && (
                        <Line label="Waiting to clear" value={order.waiting} />
                    )}
                    {order.outstanding > 0 && (
                        <Line label="Still receivable" value={order.outstanding} bad />
                    )}
                    {order.outstanding > 0 && (
                        <PayChip order={order} onPress={() => onPay(order)} />
                    )}
                </View>
            ))}

            {row.earlier.length > 0 && (
                <Text style={styles.subhead}>
                    {row.orders
                        ? `Earlier unpaid orders (${row.earlier.length})`
                        : `Unpaid orders (${row.earlier.length})`}
                </Text>
            )}
            {/* Oldest first: each order half paid or not paid yet. */}
            {row.earlier.map((order) => {
                const half = order.paid > 0;

                return (
                    <View key={order.id} style={[styles.order, styles.earlier]}>
                        <View style={styles.between}>
                            <Text style={[styles.orderTitle, { flex: 1 }]}>
                                Order {order.number} · {shortDay(order)}
                            </Text>
                            <Text
                                style={[
                                    styles.pill,
                                    half ? styles.pillHalf : styles.pillBad,
                                ]}
                            >
                                {half ? 'Half paid' : 'Not paid'}
                            </Text>
                        </View>
                        <Line label="Bill" value={order.total} />
                        {half && <Line label="Paid" value={order.paid} />}
                        <Line label="Still receivable" value={order.outstanding} bad />
                        <PayChip order={order} onPress={() => onPay(order)} />
                    </View>
                );
            })}
            {row.opening_outstanding > 0 && (
                <Line label="Old balance" value={row.opening_outstanding} bad />
            )}
            {row.last_delivery && (
                <Text style={styles.muted}>
                    Last delivery {dayLabel(row.last_delivery)}
                </Text>
            )}

            <View style={[styles.between, styles.total]}>
                <Text style={styles.totalLabel}>
                    {owes ? 'Total receivable' : 'Nothing receivable'}
                </Text>
                <Text
                    style={[
                        styles.totalValue,
                        owes && { color: colors.bad },
                    ]}
                >
                    {rupees(Math.max(0, row.balance))}
                </Text>
            </View>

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
            {owes && (
                <Button
                    label="Collect towards total"
                    icon="cash-plus"
                    tone="good"
                    onPress={() => onPay()}
                />
            )}
        </View>
    );
}

/** Take money for this one order. */
function PayChip({
    order,
    onPress,
}: {
    order: CollectionOrder;
    onPress: () => void;
}) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Pay order ${order.number}`}
            onPress={onPress}
            style={({ pressed }) => [styles.payChip, pressed && { opacity: 0.6 }]}
        >
            <Icon name="cash-plus" size={20} color={colors.good} />
            <Text style={styles.payChipText}>Pay this order</Text>
        </Pressable>
    );
}

/** "10 Dec · 1 day ago" */
function shortDay(order: CollectionOrder): string {
    const [y, m, d] = order.delivery_date.slice(0, 10).split('-').map(Number);
    const date = new Date(y, m - 1, d).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
    });
    const ago =
        order.days_ago === 0
            ? 'today'
            : order.days_ago === 1
              ? '1 day ago'
              : `${order.days_ago} days ago`;

    return `${date} · ${ago}`;
}

function Line({
    label,
    value,
    bad = false,
}: {
    label: string;
    value: number;
    bad?: boolean;
}) {
    return (
        <View style={styles.between}>
            <Text style={styles.lineLabel}>{label}</Text>
            <Text style={[styles.lineValue, bad && { color: colors.bad }]}>
                {rupees(value)}
            </Text>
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
    headerSmall: { color: '#c9d4ec', fontSize: 15, fontWeight: '600' },
    headerTitle: { color: colors.white, fontSize: 30, fontWeight: '800' },
    headerButton: {
        padding: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.14)',
    },
    dayButtons: { flexDirection: 'row', gap: 8 },
    dayButton: {
        flex: 1,
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.14)',
    },
    dayButtonText: { color: colors.white, fontSize: 16, fontWeight: '700' },
    counters: { flexDirection: 'row', gap: 8 },
    counter: {
        flex: 1,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderRadius: 12,
        padding: 10,
    },
    counterLabel: { color: '#c9d4ec', fontSize: 13, fontWeight: '600' },
    counterValue: { color: colors.white, fontSize: 17, fontWeight: '800' },
    section: {
        fontSize: 20,
        fontWeight: '800',
        color: colors.text,
        marginTop: 8,
    },
    muted: { fontSize: 16, color: colors.muted },
    card: {
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 16,
        gap: 10,
    },
    name: { fontSize: 20, fontWeight: '800', color: colors.text },
    pill: {
        fontSize: 13,
        fontWeight: '800',
        borderRadius: 99,
        paddingHorizontal: 10,
        paddingVertical: 4,
        overflow: 'hidden',
    },
    pillGood: { backgroundColor: colors.goodSoft, color: colors.good },
    pillBad: { backgroundColor: colors.badSoft, color: colors.bad },
    pillHalf: { backgroundColor: '#fff4d6', color: '#9a6700' },
    subhead: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.muted,
        textTransform: 'uppercase',
        marginTop: 4,
    },
    earlier: { borderLeftColor: colors.gold },
    order: {
        gap: 4,
        borderLeftWidth: 3,
        borderLeftColor: colors.border,
        paddingLeft: 10,
    },
    orderTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    lineLabel: { fontSize: 15, color: colors.muted, flexShrink: 1 },
    lineValue: { fontSize: 15, fontWeight: '700', color: colors.text },
    total: {
        backgroundColor: colors.background,
        borderRadius: 12,
        padding: 12,
    },
    totalLabel: { fontSize: 16, fontWeight: '600', color: colors.muted },
    totalValue: { fontSize: 21, fontWeight: '800', color: colors.text },
    buttons: { flexDirection: 'row', gap: 10 },
    payChip: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
        minHeight: 40,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.good,
        backgroundColor: colors.goodSoft,
    },
    payChipText: { fontSize: 15, fontWeight: '700', color: colors.good },
    done: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: colors.goodSoft,
        borderRadius: 12,
        padding: 12,
    },
    doneText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.good },
});
