import { useState } from 'react';
import { api } from '../api';
import { deliveryQuantity, fromBase, parseNumber, unitFor } from '../format';
import type { Transfer } from '../types';
import {
    Button,
    ErrorNote,
    Label,
    QuantityField,
    Sheet,
    useSave,
} from '../ui';

/** How much the driver really took from the other vehicle. */
export function ReceiveForm({
    transfer,
    onClose,
    onSaved,
}: {
    transfer: Transfer;
    onClose: () => void;
    onSaved: () => void;
}) {
    const type = transfer.poultry_type;
    const { busy, error, fail, save } = useSave();
    const [value, setValue] = useState({
        text: String(fromBase(transfer.quantity, unitFor(type))),
        unit: unitFor(type),
    });

    const submit = () => {
        const amount = parseNumber(value.text);

        if (!amount) {
            return fail('Enter how much you took.');
        }

        void save(
            () =>
                api.receiveTransfer(transfer.id, {
                    poultry_type: type,
                    // Broiler in kg is weight on the scale after the road.
                    ...(value.unit === 'kg' && unitFor(type) === 'maund'
                        ? { weight: amount }
                        : { quantity: amount, unit: value.unit }),
                }),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Taken over"
            subtitle={`From ${transfer.from.driver} (${transfer.from.plate_number}) · planned ${deliveryQuantity(type, transfer.quantity, transfer.order?.kg_per_maund ?? undefined)}`}
            onClose={onClose}
        >
            <Label>How much did you take?</Label>
            <QuantityField type={type} value={value} onChange={setValue} />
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
