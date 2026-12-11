import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { METHOD_LABEL, parseNumber, rupees } from '../format';
import { colors } from '../theme';
import type { CollectionCustomer, PaymentMethod } from '../types';
import {
    Button,
    Choices,
    ErrorNote,
    Input,
    Label,
    Sheet,
    useSave,
} from '../ui';

/*
| The Munshi records money a customer paid. It pays the given delivery first
| (the oldest unpaid one of the day), then the customer's oldest deliveries,
| the same as the web app's Daily collection page.
*/
export function PaymentForm({
    row,
    onClose,
    onSaved,
}: {
    row: CollectionCustomer;
    onClose: () => void;
    onSaved: (message: string) => void;
}) {
    const { busy, error, fail, save } = useSave();
    const owed = Math.max(0, row.balance);
    const [money, setMoney] = useState(owed > 0 ? String(Math.round(owed)) : '');
    const [method, setMethod] = useState<PaymentMethod>('cash');
    const [reference, setReference] = useState('');
    const [note, setNote] = useState('');

    // The day's delivery still owed, else the oldest older one.
    const order =
        row.orders?.find((o) => o.outstanding > 0) ??
        row.earlier.find((o) => o.outstanding > 0);

    const submit = () => {
        const amount = parseNumber(money);

        if (amount === null || amount <= 0) {
            return fail('Enter the money received.');
        }

        if (method === 'cheque' && reference.trim() === '') {
            return fail('Enter the cheque number.');
        }

        void save(
            () =>
                api.pay({
                    customer_id: row.customer.id,
                    order_id: order?.id,
                    amount,
                    method,
                    reference: reference.trim() || undefined,
                    note: note.trim() || undefined,
                }),
            () =>
                onSaved(
                    `${rupees(amount)} received from ${row.customer.name}.`,
                ),
        );
    };

    return (
        <Sheet
            title="Collect payment"
            subtitle={row.customer.name}
            onClose={onClose}
        >
            <View style={[styles.between, styles.owed]}>
                <Text style={styles.owedLabel}>Owes now</Text>
                <Text style={styles.owedValue}>{rupees(owed)}</Text>
            </View>

            <Label>Money received</Label>
            <Input
                value={money}
                onChangeText={setMoney}
                keyboardType="number-pad"
                selectTextOnFocus
                placeholder="0"
                accessibilityLabel="Money received"
                style={{ fontSize: 24, fontWeight: '700' }}
            />

            <Label>How</Label>
            <Choices
                options={(
                    ['cash', 'online', 'bank', 'cheque'] as PaymentMethod[]
                ).map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
                value={method}
                onChange={setMethod}
            />

            {method !== 'cash' && (
                <>
                    <Label>
                        {method === 'cheque'
                            ? 'Cheque number'
                            : 'Transaction id (optional)'}
                    </Label>
                    <Input
                        value={reference}
                        onChangeText={setReference}
                        autoCapitalize="characters"
                        accessibilityLabel="Reference"
                    />
                </>
            )}

            <Label>Note (optional)</Label>
            <Input
                value={note}
                onChangeText={setNote}
                accessibilityLabel="Note"
            />

            <ErrorNote message={error} />
            <Button
                label="Save payment"
                icon="cash-check"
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
    owed: {
        backgroundColor: colors.background,
        borderRadius: 12,
        padding: 14,
    },
    owedLabel: { fontSize: 17, fontWeight: '600', color: colors.muted },
    owedValue: { fontSize: 24, fontWeight: '800', color: colors.text },
});
