import { useState } from 'react';
import { api } from '../api';
import { parseNumber, TRADE_UNIT, TYPE_LABEL } from '../format';
import type { PoultryType, Unit } from '../types';
import {
    Button,
    Choices,
    ErrorNote,
    Label,
    QuantityField,
    Sheet,
    useSave,
} from '../ui';

export function ReturnForm({
    tripId,
    onClose,
    onSaved,
}: {
    /** The trip whose vehicle the birds come off. */
    tripId: number;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const [type, setType] = useState<PoultryType>('broiler');
    const [value, setValue] = useState<{ text: string; unit: Unit }>({
        text: '',
        unit: TRADE_UNIT.broiler,
    });

    const submit = () => {
        const amount = parseNumber(value.text);

        if (!amount) {
            return fail('Enter how much you are bringing back.');
        }

        void save(
            () =>
                api.returnStock({
                    trip_id: tripId,
                    poultry_type: type,
                    // Broiler typed in kg is weight on the scale as it came off the vehicle.
                    ...(value.unit === 'kg' && TRADE_UNIT[type] === 'maund'
                        ? { weight: amount }
                        : { quantity: amount, unit: value.unit }),
                }),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Bring back stock"
            subtitle="Unsold birds for the warehouse"
            onClose={onClose}
        >
            <Label>Which type?</Label>
            <Choices
                options={(Object.keys(TYPE_LABEL) as PoultryType[]).map(
                    (t) => ({ value: t, label: TYPE_LABEL[t] }),
                )}
                value={type}
                onChange={(next) => {
                    setType(next);
                    setValue({ text: '', unit: TRADE_UNIT[next] });
                }}
            />
            <Label>How much?</Label>
            <QuantityField
                delivery
                weigh
                type={type}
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
