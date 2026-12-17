import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import {
    fromBase,
    parseNumber,
    quantity,
    rupees,
    toBase,
    unitFor,
} from '../format';
import { colors } from '../theme';
import type { Order } from '../types';
import {
    Button,
    Choices,
    ErrorNote,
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
    const [money, setMoney] = useState('');
    const [method, setMethod] = useState<'cash' | 'online'>('cash');

    // Shown as a guide; the server works out the real bill.
    const bill = order.items.reduce((sum, item) => {
        const value = values[item.id];

        return (
            sum +
            toBase(parseNumber(value.text) ?? 0, value.unit) * (item.rate ?? 0)
        );
    }, 0);

    const submit = () => {
        const items = order.items.map((item) => ({
            id: item.id,
            delivered_quantity: parseNumber(values[item.id].text),
            unit: values[item.id].unit,
        }));
        const amount = money.trim() === '' ? 0 : parseNumber(money);

        if (items.some((item) => item.delivered_quantity === null)) {
            return fail('Enter how much you delivered.');
        }

        if (amount === null) {
            return fail('Enter the money received, or leave it empty.');
        }

        void save(
            () =>
                api.deliver(order.id, {
                    items: items.map((item) => ({
                        ...item,
                        delivered_quantity: item.delivered_quantity ?? 0,
                    })),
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
                            Ordered {quantity(item.poultry_type, item.quantity)}
                        </Text>
                    </View>
                    <QuantityField
                        type={item.poultry_type}
                        value={values[item.id]}
                        onChange={(value) =>
                            setValues((all) => ({ ...all, [item.id]: value }))
                        }
                    />
                </View>
            ))}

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
    billLabel: { fontSize: 17, fontWeight: '600', color: colors.muted },
    billValue: { fontSize: 24, fontWeight: '800', color: colors.text },
});
