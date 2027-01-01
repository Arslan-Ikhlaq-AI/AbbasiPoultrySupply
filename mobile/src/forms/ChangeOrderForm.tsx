import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { api } from '../api';
import { fromBase, rupees, TYPE_LABEL, unitFor } from '../format';
import { colors } from '../theme';
import type { Order, PoultryType, TypeStock } from '../types';
import { Button, ErrorNote, Sheet, useSave } from '../ui';
import { lineQuantity, linesToSend, OrderLines } from './OrderLines';
import type { Line } from './OrderLines';

/** What the order has, and an empty box for every other type. */
function startLines(order: Order): Line[] {
    const kgPerMaund = order.items.find(
        (i) => i.poultry_type === 'broiler',
    )?.kg_per_maund;

    return [
        ...order.items.map((item) => ({
            key: `item-${item.id}`,
            id: item.id,
            type: item.poultry_type,
            value: {
                text: String(
                    fromBase(item.quantity, unitFor(item.poultry_type)),
                ),
                unit: unitFor(item.poultry_type),
            },
            kgPerMaund: item.kg_per_maund,
        })),
        ...(Object.keys(TYPE_LABEL) as PoultryType[])
            .filter((type) => !order.items.some((i) => i.poultry_type === type))
            .map((type) => ({
                key: type,
                type,
                value: { text: '', unit: unitFor(type) },
                kgPerMaund,
            })),
    ];
}

/** The customer wants more, less or another type than was ordered. */
export function ChangeOrderForm({
    order,
    stock,
    onClose,
    onSaved,
}: {
    order: Order;
    stock: TypeStock[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const [lines, setLines] = useState<Line[]>(() => startLines(order));

    const submit = () => {
        if (lines.some((line) => lineQuantity(line) === null)) {
            return fail('Enter the quantity as a number.');
        }

        const items = linesToSend(lines);

        if (items.length === 0) {
            return fail(
                'Enter how much the customer wants. If they want nothing, press "Not delivered".',
            );
        }

        void save(() => api.changeOrder(order.id, items), onSaved);
    };

    return (
        <Sheet
            title="Change order"
            subtitle={`${order.customer.name} · order ${order.number}`}
            onClose={onClose}
        >
            <Text style={styles.hint}>
                How much does the customer want now? Leave a box empty if they do
                not want that type.
            </Text>
            <OrderLines lines={lines} stock={stock} onChange={setLines} />
            {order.manual_amount != null && (
                <Text style={styles.hint}>
                    The office typed a bill of {rupees(order.manual_amount)}. If
                    you change the order, the bill is worked out from the rate
                    again.
                </Text>
            )}
            <ErrorNote message={error} />
            <Button
                label="Save order"
                icon="check"
                tone="good"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}

const styles = StyleSheet.create({
    hint: { fontSize: 16, color: colors.muted },
});
