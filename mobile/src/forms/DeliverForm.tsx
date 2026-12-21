import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import {
    deliveryQuantity,
    deliveryWeight,
    fromBase,
    parseNumber,
    rupees,
    unitFor,
    weighedBase,
    weightRule,
} from '../format';
import { colors } from '../theme';
import type { Order } from '../types';
import {
    Button,
    Choices,
    ErrorNote,
    Icon,
    Input,
    Label,
    QuantityField,
    Sheet,
    TypeBadge,
    useSave,
} from '../ui';
import type { Quantity } from '../ui';

export function DeliverForm({
    order,
    onClose,
    onSaved,
}: {
    order: Order;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const [values, setValues] = useState<Record<number, Quantity>>(() =>
        Object.fromEntries(
            order.items.map((item) => [
                item.id,
                {
                    text: String(
                        fromBase(item.quantity, unitFor(item.poultry_type)),
                    ),
                    unit: unitFor(item.poultry_type),
                },
            ]),
        ),
    );
    // Ticked when less than the order was given because the vehicle had no more.
    const [emptied, setEmptied] = useState<Record<number, boolean>>({});
    const [money, setMoney] = useState('');
    const [method, setMethod] = useState<'cash' | 'online'>('cash');

    /** What was typed for a line, as it is stored (null while it is not a number). */
    const given = (item: Order['items'][number]): number | null => {
        const typed = parseNumber(values[item.id].text);

        return typed === null
            ? null
            : weighedBase(
                  item.poultry_type,
                  typed,
                  values[item.id].unit,
                  item.kg_per_maund,
              );
    };

    /** How much less than the order (0 when it is all there). */
    const short = (item: Order['items'][number]): number => {
        const base = given(item);

        return base === null ? 0 : Math.max(0, item.quantity - base);
    };

    const broiler = order.items.find((i) => i.poultry_type === 'broiler');

    // Shown as a guide; the server works out the real bill.
    const bill = order.items.reduce(
        (sum, item) => sum + (given(item) ?? 0) * (item.rate ?? 0),
        0,
    );

    const submit = () => {
        const amount = money.trim() === '' ? 0 : parseNumber(money);

        if (order.items.some((item) => given(item) === null)) {
            return fail('Enter how much you delivered.');
        }

        if (amount === null) {
            return fail('Enter the money received, or leave it empty.');
        }

        const items = order.items.map((item) => {
            const { text, unit } = values[item.id];
            const typed = parseNumber(text) ?? 0;
            const nothing_left = short(item) > 0.01 && !!emptied[item.id];

            // Broiler typed in kg is weight on the customer's scale.
            return unit === 'kg' && unitFor(item.poultry_type) === 'maund'
                ? { id: item.id, delivered_weight: typed, nothing_left }
                : { id: item.id, delivered_quantity: typed, unit, nothing_left };
        });

        void save(
            () =>
                api.deliver(order.id, {
                    items,
                    amount_collected: amount,
                    method,
                }),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Delivered"
            subtitle={`${order.customer.name} · order ${order.number}`}
            onClose={onClose}
        >
            {order.items.map((item) => (
                <View key={item.id} style={{ gap: 10 }}>
                    <View style={styles.between}>
                        <TypeBadge type={item.poultry_type} />
                        <Text style={styles.ordered}>
                            Ordered{' '}
                            {deliveryQuantity(
                                item.poultry_type,
                                item.quantity,
                                item.kg_per_maund,
                            )}
                        </Text>
                    </View>
                    <QuantityField
                        delivery
                        weigh
                        kgPerMaund={item.kg_per_maund}
                        type={item.poultry_type}
                        value={values[item.id]}
                        onChange={(value) =>
                            setValues((all) => ({ ...all, [item.id]: value }))
                        }
                    />
                    {short(item) > 0.01 && (
                        <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: !!emptied[item.id] }}
                            onPress={() =>
                                setEmptied((all) => ({
                                    ...all,
                                    [item.id]: !all[item.id],
                                }))
                            }
                            style={[
                                styles.tick,
                                emptied[item.id] && styles.tickOn,
                            ]}
                        >
                            <Icon
                                name={
                                    emptied[item.id]
                                        ? 'checkbox-marked'
                                        : 'checkbox-blank-outline'
                                }
                                color={
                                    emptied[item.id]
                                        ? colors.orange
                                        : colors.muted
                                }
                            />
                            <View style={{ flex: 1 }}>
                                <Text style={styles.tickTitle}>
                                    The vehicle had no more (
                                    {missing(item, short(item))}{' '}
                                    short)
                                </Text>
                                <Text style={styles.ordered}>
                                    What is missing is saved as weight loss.
                                    Leave this open if the rest is still in
                                    the vehicle.
                                </Text>
                            </View>
                        </Pressable>
                    )}
                </View>
            ))}

            {broiler && (
                <Text style={styles.ordered}>
                    {weightRule(broiler.kg_per_maund)} The bill is for the full maund.
                </Text>
            )}

            {bill > 0 && (
                <View style={[styles.between, styles.bill]}>
                    <Text style={styles.billLabel}>Bill</Text>
                    <Text style={styles.billValue}>{rupees(bill)}</Text>
                </View>
            )}

            <Label>Money received (leave empty if none)</Label>
            <Input
                value={money}
                onChangeText={setMoney}
                keyboardType="number-pad"
                placeholder="0"
                accessibilityLabel="Money received"
                style={{ fontSize: 24, fontWeight: '700' }}
            />
            <Choices
                options={[
                    { value: 'cash', label: 'Cash' },
                    { value: 'online', label: 'JazzCash / Easypaisa' },
                ]}
                value={method}
                onChange={setMethod}
            />

            <ErrorNote message={error} />
            <Button
                label="Save delivery"
                icon="check"
                tone="good"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}

/** "8 kg", "5 pcs": how much less than the order, as the customer counts it. */
function missing(item: Order['items'][number], base: number) {
    const unit = unitFor(item.poultry_type);

    return unit === 'piece'
        ? `${base} pcs`
        : `${Number(deliveryWeight(item.poultry_type, base, item.kg_per_maund).toFixed(2))} kg`;
}

const styles = StyleSheet.create({
    between: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    ordered: { fontSize: 15, color: colors.muted, flexShrink: 1 },
    bill: {
        backgroundColor: colors.background,
        borderRadius: 12,
        padding: 14,
    },
    tick: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
        padding: 12,
    },
    tickOn: { borderColor: colors.orange },
    tickTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    billLabel: { fontSize: 17, fontWeight: '600', color: colors.muted },
    billValue: { fontSize: 24, fontWeight: '800', color: colors.text },
});
