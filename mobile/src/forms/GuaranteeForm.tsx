import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { fromBase, parseNumber, quantity, toBase, unitFor } from '../format';
import { colors } from '../theme';
import type { Pickup } from '../types';
import type { Quantity } from '../ui';
import { Button, ErrorNote, Label, QuantityField, Sheet, useSave } from '../ui';

type Place = 'warehouse' | 'died' | 'back';

/**
 * Taken on guarantee and the selling is done: how much was delivered, and where
 * the rest went (our warehouse, dead or lost, back to the vendor). Everything is
 * filled in from the trip and can be changed. What is left goes to the warehouse
 * by itself until somebody types there.
 */
export function GuaranteeForm({
    pickup,
    onClose,
    onSaved,
}: {
    pickup: Pickup;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const type = pickup.poultry_type;
    const unit = unitFor(type);
    const collected = pickup.collected_quantity ?? 0;
    // As it was when the form opened; a refresh must not change what was typed.
    const [start] = useState(pickup.guarantee);
    const box = (base: number): Quantity => ({
        text: String(fromBase(round(base), unit)),
        unit,
    });
    const base = (value: Quantity) =>
        round(toBase(parseNumber(value.text) ?? 0, value.unit));

    const startLeft = start?.left ?? start?.given_back ?? 0;
    const startDied = start?.died ?? 0;
    const [delivered, setDelivered] = useState(() =>
        box(start?.delivered ?? collected - startDied - startLeft),
    );
    const [died, setDied] = useState(() => box(startDied));
    const [back, setBack] = useState(() =>
        box(start?.finished ? start.given_back : 0),
    );
    // null = all that is left.
    const [typed, setTyped] = useState<Quantity | null>(() => {
        if (!start?.finished) {
            return null;
        }

        const kept = start.warehouse ?? 0;
        const rest =
            base(delivered) + kept + start.died + start.given_back - collected;

        return Math.abs(rest) <= 0.02 ? null : box(kept);
    });

    const left = round(Math.max(0, collected - base(delivered)));
    const warehouse =
        typed ?? box(Math.max(0, left - base(died) - base(back)));
    const missing = round(
        collected - base(delivered) - base(warehouse) - base(died) - base(back),
    );
    const tooMuch = missing < -0.02;

    const putAll = (place: Place) => {
        setTyped(null);
        setDied(box(place === 'died' ? left : 0));
        setBack(box(place === 'back' ? left : 0));
    };

    const submit = () => {
        if (parseNumber(delivered.text) === null) {
            return fail('Enter how much was delivered (0 if nothing).');
        }

        if (tooMuch) {
            return fail('This is more than you collected.');
        }

        const amount = (value: Quantity) => parseNumber(value.text) ?? 0;

        void save(
            () =>
                api.finishGuarantee(pickup.id, {
                    poultry_type: type,
                    delivered: amount(delivered),
                    delivered_unit: delivered.unit,
                    warehouse: amount(warehouse),
                    warehouse_unit: warehouse.unit,
                    died: amount(died),
                    died_unit: died.unit,
                    given_back: amount(back),
                    given_back_unit: back.unit,
                }),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Guarantee"
            subtitle={`${pickup.vendor.name} · picked ${quantity(type, collected)}`}
            onClose={onClose}
        >
            {(start?.open_orders ?? 0) > 0 && (
                <Text style={{ fontSize: 16, color: colors.bad }}>
                    Some orders are not delivered yet. It is better to do this
                    after them.
                </Text>
            )}
            <Text style={styles.muted}>
                The numbers are filled in for you. Change any of them.
            </Text>
            <Label>Delivered to customers</Label>
            <QuantityField
                type={type}
                value={delivered}
                onChange={setDelivered}
            />
            {left >= 0.01 && (
                <>
                    <Text style={styles.strong}>
                        Left: {quantity(type, left)}. Where did it go?
                    </Text>
                    <View style={{ gap: 8 }}>
                        <Button
                            label="All to warehouse"
                            icon="warehouse"
                            tone="plain"
                            onPress={() => putAll('warehouse')}
                        />
                        <Button
                            label="All dead / lost"
                            icon="close-circle"
                            tone="plain"
                            onPress={() => putAll('died')}
                        />
                        <Button
                            label="All back to vendor"
                            icon="undo"
                            tone="plain"
                            onPress={() => putAll('back')}
                        />
                    </View>
                </>
            )}
            <Label>Dead / lost</Label>
            <QuantityField type={type} value={died} onChange={setDied} />
            <Label>Given back to vendor</Label>
            <QuantityField type={type} value={back} onChange={setBack} />
            <Label>Kept in our warehouse</Label>
            <QuantityField type={type} value={warehouse} onChange={setTyped} />
            {Math.abs(missing) > 0.02 && (
                <Text style={[styles.strong, { color: colors.bad }]}>
                    {tooMuch
                        ? `This is ${quantity(type, -missing)} more than was picked.`
                        : `${quantity(type, missing)} is not written anywhere yet.`}
                </Text>
            )}
            <ErrorNote message={error} />
            <Button
                label="Save"
                icon="check"
                tone="good"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

const styles = StyleSheet.create({
    muted: { fontSize: 16, color: colors.muted },
    strong: { fontSize: 18, fontWeight: '700', color: colors.text },
});
