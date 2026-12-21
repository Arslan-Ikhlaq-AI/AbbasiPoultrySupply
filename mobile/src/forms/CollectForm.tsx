import { useState } from 'react';
import { api } from '../api';
import { fromBase, parseNumber, quantity, unitFor } from '../format';
import type { Pickup } from '../types';
import {
    Button,
    Choices,
    ErrorNote,
    Label,
    QuantityField,
    Sheet,
    useSave,
} from '../ui';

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
        text: String(fromBase(pickup.quantity, unitFor(pickup.poultry_type))),
        unit: unitFor(pickup.poultry_type),
    });
    const [guarantee, setGuarantee] = useState<'no' | 'yes'>(
        pickup.on_guarantee ? 'yes' : 'no',
    );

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
                    on_guarantee: guarantee === 'yes',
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
            <Label>On guarantee? (pay only for what is delivered)</Label>
            <Choices
                options={[
                    { value: 'no', label: 'No' },
                    { value: 'yes', label: 'Yes' },
                ]}
                value={guarantee}
                onChange={setGuarantee}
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
