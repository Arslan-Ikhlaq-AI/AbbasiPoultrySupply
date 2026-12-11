import { useState } from 'react';
import { api } from '../api';
import { parseNumber, quantity, unitsFor } from '../format';
import type { Pickup } from '../types';
import { Button, ErrorNote, Label, QuantityField, Sheet, useSave } from '../ui';

export function CollectForm({
    pickup,
    onClose,
    onSaved,
}: {
    pickup: Pickup;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const [value, setValue] = useState({
        text: String(pickup.quantity),
        unit: unitsFor(pickup.poultry_type)[0],
    });

    const submit = () => {
        const amount = parseNumber(value.text);

        if (!amount) {
            return fail('Enter how much you collected.');
        }

        void save(
            () =>
                api.collect(pickup.id, {
                    poultry_type: pickup.poultry_type,
                    quantity: amount,
                    unit: value.unit,
                }),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Collected"
            subtitle={`${pickup.vendor.name} · planned ${quantity(pickup.poultry_type, pickup.quantity)}`}
            onClose={onClose}
        >
            <Label>How much did you collect?</Label>
            <QuantityField
                type={pickup.poultry_type}
                value={value}
                onChange={setValue}
            />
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
