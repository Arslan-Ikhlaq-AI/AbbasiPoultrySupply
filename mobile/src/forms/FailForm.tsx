import { useState } from 'react';
import { api } from '../api';
import type { Order } from '../types';
import { Button, Choices, ErrorNote, Input, Label, Sheet, useSave } from '../ui';

const REASONS = ['Shop closed', 'Customer refused', 'Could not find the place'];

export function FailForm({
    order,
    onClose,
    onSaved,
}: {
    order: Order;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const [reason, setReason] = useState('');

    const submit = () => {
        if (reason.trim() === '') {
            return fail('Choose or write what happened.');
        }

        void save(() => api.fail(order.id, reason.trim()), onSaved);
    };

    return (
        <Sheet
            title="Not delivered"
            subtitle={`${order.customer.name} · order ${order.number}`}
            onClose={onClose}
        >
            <Label>What happened?</Label>
            <Choices
                options={REASONS.map((r) => ({ value: r, label: r }))}
                value={reason}
                onChange={setReason}
            />
            <Input
                value={reason}
                onChangeText={setReason}
                placeholder="Or write it here"
                maxLength={500}
                accessibilityLabel="Reason"
            />
            <ErrorNote message={error} />
            <Button
                label="Save as not delivered"
                icon="close-circle"
                tone="bad"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}
