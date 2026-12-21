import { useState } from 'react';
import { Text } from 'react-native';
import { api } from '../api';
import { fromBase, parseNumber, quantity, toBase, unitFor } from '../format';
import { colors } from '../theme';
import type { Pickup } from '../types';
import { Button, ErrorNote, Label, QuantityField, Sheet, useSave } from '../ui';

/**
 * Taken on guarantee and the selling is done: how much died and how much goes
 * back to the vendor (both already filled in). The rest was delivered, and is
 * what the office pays for.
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
    const [died, setDied] = useState({
        text: String(fromBase(start?.died ?? 0, unit)),
        unit,
    });
    const [back, setBack] = useState({
        text: String(fromBase(start?.given_back ?? 0, unit)),
        unit,
    });

    const diedAmount = parseNumber(died.text) ?? 0;
    const backAmount = parseNumber(back.text) ?? 0;
    const delivered =
        collected - toBase(diedAmount, died.unit) - toBase(backAmount, back.unit);

    const submit = () => {
        if (delivered < -0.02) {
            return fail('This is more than you collected.');
        }

        void save(
            () =>
                api.finishGuarantee(pickup.id, {
                    poultry_type: type,
                    died: diedAmount,
                    died_unit: died.unit,
                    given_back: backAmount,
                    given_back_unit: back.unit,
                }),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Finish guarantee"
            subtitle={`${pickup.vendor.name} · collected ${quantity(type, collected)}`}
            onClose={onClose}
        >
            {(start?.open_orders ?? 0) > 0 && (
                <Text style={{ fontSize: 16, color: colors.bad }}>
                    Some orders are not delivered yet. It is better to do this
                    after them.
                </Text>
            )}
            <Label>How much died?</Label>
            <QuantityField type={type} value={died} onChange={setDied} />
            <Label>How much goes back to the vendor?</Label>
            <QuantityField type={type} value={back} onChange={setBack} />
            <Text
                style={{ fontSize: 18, fontWeight: '700', color: colors.text }}
            >
                Delivered: {quantity(type, Math.max(0, delivered))}
            </Text>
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
