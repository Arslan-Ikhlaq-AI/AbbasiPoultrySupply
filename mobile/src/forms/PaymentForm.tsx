import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { METHOD_LABEL, parseNumber, rupees } from '../format';
import { colors } from '../theme';
import type {
    CollectionCustomer,
    CollectionOrder,
    PaymentMethod,
} from '../types';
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
| The Munshi records money a customer paid. With an order (the "Pay this
| order" button) it pays that order first. The rest, or all of it when they
| pay towards the total, is shared out by the server: earlier orders (oldest
| first), then the old dues, then today's order, the same as the web app's
| Daily collection page. A part paid order stays on the list with what is
| left until it is paid in full.
*/
export function PaymentForm({
    row,
    order: chosen,
    onClose,
    onSaved,
}: {
    row: CollectionCustomer;
    /** Pay this one order (else towards the total). */
    order?: CollectionOrder;
    onClose: () => void;
    onSaved: (message: string) => void;
}) {
    const { busy, error, fail, save } = useSave();
    const total = Math.max(0, row.balance);
    const owed = chosen ? chosen.outstanding : total;
    const [money, setMoney] = useState(
        owed > 0 ? String(Math.round(owed)) : '',
    );
    const [method, setMethod] = useState<PaymentMethod>('cash');
    const [reference, setReference] = useState('');
    const [note, setNote] = useState('');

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
                    order_id: chosen?.id,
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
            title={chosen ? `Pay order ${chosen.number}` : 'Collect payment'}
            subtitle={row.customer.name}
            onClose={onClose}
        >
            <View style={[styles.between, styles.owed]}>
                <Text style={styles.owedLabel}>
                    {chosen ? 'Receivable for this order' : 'Total receivable'}
                </Text>
                <Text style={styles.owedValue}>{rupees(owed)}</Text>
            </View>
            {chosen && total > owed && (
                <Text style={styles.hint}>
                    Total receivable {rupees(total)}. Pay less to leave the rest on
                    this order; anything more goes to their older orders.
                </Text>
            )}
            {!chosen && total > 0 && (
                <Text style={styles.hint}>
                    Pays the oldest orders first, then the old dues, then
                    today's order.
                </Text>
            )}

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
                    [
                        'cash',
                        'easypaisa',
                        'jazzcash',
                        'bank',
                        'cheque',
                    ] as PaymentMethod[]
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
    hint: { fontSize: 15, color: colors.muted },
});
