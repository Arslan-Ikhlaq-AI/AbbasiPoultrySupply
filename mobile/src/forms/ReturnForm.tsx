import { useState } from 'react';
import { api } from '../api';
import { parseNumber, TYPE_LABEL, UNITS } from '../format';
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
    onClose,
    onSaved,
}: {
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const [type, setType] = useState<PoultryType>('broiler');
    const [value, setValue] = useState<{ text: string; unit: Unit }>({
        text: '',
        unit: 'kg',
    });

    const submit = () => {
        const amount = parseNumber(value.text);

        if (!amount) {
            return fail('Enter how much you are bringing back.');
        }

        void save(
            () =>
                api.returnStock({
                    poultry_type: type,
                    quantity: amount,
                    unit: value.unit,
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
                    setValue({ text: '', unit: UNITS[next][0] });
                }}
            />
            <Label>How much?</Label>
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
