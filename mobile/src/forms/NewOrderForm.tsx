import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { api } from '../api';
import {
    deliveryQuantity,
    parseNumber,
    rupees,
    toBase,
    typeLabel,
    unitFor,
} from '../format';
import { colors } from '../theme';
import type {
    Order,
    PoultryType,
    SaleCustomer,
    SaleOptions,
    TypeStock,
} from '../types';
import {
    Button,
    Choices,
    ErrorNote,
    Icon,
    Input,
    Label,
    Sheet,
    useSave,
} from '../ui';
import { baseRate, lineQuantity, linesToSend, OrderLines } from './OrderLines';
import type { Line } from './OrderLines';

/** More rows than this are slow on old phones: the search finds the rest. */
const MAX_ROWS = 40;

/**
 * Somebody buys on the way: a regular customer from the list, or a random one
 * with a name and number. It is handed over at once, so it is saved as
 * delivered, with the money received.
 */
export function NewOrderForm({
    tripId,
    stock,
    deliveries,
    onChangeOrder,
    onClose,
    onSaved,
}: {
    tripId: number;
    stock: TypeStock[];
    deliveries: Order[];
    /** The chosen customer has an order on this trip already: change that one. */
    onChangeOrder: (order: Order) => void;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    // The same for every try: the server saves the sale once when the signal drops.
    const [clientRef] = useState(
        () =>
            `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`,
    );
    const [options, setOptions] = useState<SaleOptions | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [who, setWho] = useState<'regular' | 'random'>('regular');
    const [search, setSearch] = useState('');
    const [chosen, setChosen] = useState<SaleCustomer | null>(null);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [lines, setLines] = useState<Line[]>(() =>
        stock
            .filter((row) => row.on_vehicle >= 0.01)
            .map((row) => ({
                key: row.poultry_type,
                type: row.poultry_type,
                value: { text: '', unit: unitFor(row.poultry_type) },
            })),
    );
    // Typed over by the driver; missing = the day's rate.
    const [typedRates, setTypedRates] = useState<
        Partial<Record<PoultryType, string>>
    >({});
    const [billText, setBillText] = useState<string | null>(null);
    const [money, setMoney] = useState('');
    const [method, setMethod] = useState<'cash' | 'easypaisa' | 'jazzcash'>(
        'cash',
    );

    const load = useCallback(async () => {
        setLoadError(null);

        try {
            setOptions((await api.saleOptions(tripId)).data);
        } catch (e) {
            setLoadError(e instanceof Error ? e.message : 'Please try again.');
        }
    }, [tripId]);

    useEffect(() => {
        void load();
    }, [load]);

    const choose = (customer: SaleCustomer | null) => {
        const order = deliveries.find((o) => o.id === customer?.open_order_id);

        if (order) {
            return onChangeOrder(order);
        }

        setChosen(customer);
        setLines((all) =>
            all.map((l) => ({ ...l, kgPerMaund: customer?.kg_per_maund })),
        );
    };

    const rateText = (type: PoultryType): string => {
        const rate = options?.rates[type];

        return (
            typedRates[type] ??
            (rate == null
                ? ''
                : String(Number(toBase(rate, unitFor(type)).toFixed(2))))
        );
    };

    /** What the customer pays per kg / piece. */
    const netRate = (type: PoultryType): number => {
        const rate =
            typedRates[type] === undefined
                ? (options?.rates[type] ?? 0)
                : (baseRate(type, rateText(type)) ?? 0);

        return Math.max(0, rate - (chosen?.discounts[type] ?? 0));
    };

    const bill = lines.reduce(
        (sum, line) => sum + (lineQuantity(line) ?? 0) * netRate(line.type),
        0,
    );

    const submit = () => {
        if (who === 'random' && name.trim() === '') {
            return fail('Enter the name of the customer.');
        }

        if (who === 'random' && phone.replace(/\D/g, '').length < 10) {
            return fail('Enter the phone number, e.g. 0300 1234567.');
        }

        if (lines.some((line) => lineQuantity(line) === null)) {
            return fail('Enter the quantity as a number.');
        }

        const sold = lines.filter((line) => (lineQuantity(line) ?? 0) > 0);

        if (sold.length === 0) {
            return fail('Enter how much you delivered.');
        }

        const over = sold.find(
            (line) =>
                (lineQuantity(line) ?? 0) -
                    (stock.find((s) => s.poultry_type === line.type)
                        ?.on_vehicle ?? 0) >
                0.02,
        );

        if (over) {
            return fail(
                `Only ${deliveryQuantity(over.type, stock.find((s) => s.poultry_type === over.type)?.on_vehicle ?? 0, over.kgPerMaund)} of ${typeLabel(over.type)} is left in the vehicle.`,
            );
        }

        const typedBill = billText === null ? null : parseNumber(billText);

        if (billText !== null && typedBill === null) {
            return fail('Enter the bill.');
        }

        const noRate = sold.find(
            (line) => baseRate(line.type, rateText(line.type)) === null,
        );

        if (noRate && typedBill === null) {
            return fail(`Enter the rate of ${typeLabel(noRate.type)}.`);
        }

        const amount = money.trim() === '' ? 0 : parseNumber(money);

        if (amount === null) {
            return fail('Enter the money received, or leave it empty.');
        }

        void save(
            () =>
                api.newOrder({
                    trip_id: tripId,
                    client_ref: clientRef,
                    ...(who === 'regular' && chosen
                        ? { customer_id: chosen.id }
                        : { customer: { name: name.trim(), phone } }),
                    items: linesToSend(lines).map((item) => {
                        const typed = typedRates[item.poultry_type];
                        const rate =
                            typed === undefined
                                ? null
                                : baseRate(item.poultry_type, typed);

                        return { ...item, ...(rate !== null && { rate }) };
                    }),
                    ...(typedBill !== null && { bill_amount: typedBill }),
                    amount_collected: amount,
                    method,
                }),
            onSaved,
        );
    };

    const ready = who === 'random' || chosen !== null;

    return (
        <Sheet
            title="New order"
            subtitle="Sell what is in the vehicle"
            onClose={onClose}
        >
            {lines.length === 0 && (
                <Text style={styles.hint}>
                    Nothing is in the vehicle. To change what a customer ordered,
                    press “Change order” on their card.
                </Text>
            )}
            <ErrorNote message={loadError} />
            {loadError && (
                <Button
                    label="Try again"
                    icon="refresh"
                    tone="plain"
                    onPress={() => void load()}
                />
            )}
            {!options && !loadError && (
                <ActivityIndicator size="large" color={colors.navy} />
            )}

            {options && (
                <>
                    <Choices
                        options={[
                            { value: 'regular', label: 'Regular customer' },
                            { value: 'random', label: 'Random customer' },
                        ]}
                        value={who}
                        onChange={(next) => {
                            setWho(next);
                            choose(null);
                        }}
                    />

                    {who === 'regular' && !chosen && (
                        <CustomerList
                            customers={options.customers}
                            search={search}
                            onSearch={setSearch}
                            onChoose={choose}
                        />
                    )}

                    {who === 'regular' && chosen && (
                        <View style={styles.chosen}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.name}>{chosen.name}</Text>
                                <Text style={styles.hint}>
                                    {[chosen.area, chosen.phone_display]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </Text>
                                {chosen.order_today === 'elsewhere' && (
                                    <Text style={styles.warn}>
                                        They already have an order today that is
                                        not on your list. This one is extra.
                                    </Text>
                                )}
                            </View>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Choose another customer"
                                onPress={() => choose(null)}
                                style={styles.icon}
                            >
                                <Icon name="close" />
                            </Pressable>
                        </View>
                    )}

                    {who === 'random' && (
                        <>
                            <Label>Name</Label>
                            <Input
                                value={name}
                                onChangeText={setName}
                                accessibilityLabel="Customer name"
                            />
                            <Label>Phone number</Label>
                            <Input
                                value={phone}
                                onChangeText={setPhone}
                                keyboardType="phone-pad"
                                placeholder="0300 1234567"
                                accessibilityLabel="Customer phone"
                            />
                        </>
                    )}
                </>
            )}

            {options && ready && lines.length > 0 && (
                <>
                    <Label>How much did you deliver?</Label>
                    <OrderLines
                        lines={lines}
                        stock={stock}
                        rates={Object.fromEntries(
                            lines.map((l) => [l.type, rateText(l.type)]),
                        )}
                        onChange={setLines}
                        onRate={(type, text) =>
                            setTypedRates((all) => ({ ...all, [type]: text }))
                        }
                    />

                    <Label>Bill</Label>
                    <Input
                        value={billText ?? String(Math.round(bill))}
                        onChangeText={setBillText}
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        accessibilityLabel="Bill"
                        style={styles.big}
                    />
                    {billText === null ? (
                        <Text style={styles.hint}>
                            Worked out from the rate
                            {lines.some(
                                (l) =>
                                    (lineQuantity(l) ?? 0) > 0 &&
                                    (chosen?.discounts[l.type] ?? 0) > 0,
                            )
                                ? ' less their usual discount'
                                : ''}
                            . Type another amount to change it.
                        </Text>
                    ) : (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => setBillText(null)}
                            style={{ paddingVertical: 8 }}
                        >
                            <Text style={styles.warn}>
                                Use the bill by the rate: {rupees(bill)}
                            </Text>
                        </Pressable>
                    )}

                    <Label>Money received (leave empty if none)</Label>
                    <Input
                        value={money}
                        onChangeText={setMoney}
                        keyboardType="number-pad"
                        placeholder="0"
                        accessibilityLabel="Money received"
                        style={styles.big}
                    />
                    <Choices
                        options={[
                            { value: 'cash', label: 'Cash' },
                            { value: 'easypaisa', label: 'Easypaisa' },
                            { value: 'jazzcash', label: 'JazzCash' },
                        ]}
                        value={method}
                        onChange={setMethod}
                    />

                    <ErrorNote message={error} />
                    <Button
                        label="Save order"
                        icon="check"
                        tone="good"
                        busy={busy}
                        onPress={submit}
                    />
                </>
            )}
        </Sheet>
    );
}

function CustomerList({
    customers,
    search,
    onSearch,
    onChoose,
}: {
    customers: SaleCustomer[];
    search: string;
    onSearch: (text: string) => void;
    onChoose: (customer: SaleCustomer) => void;
}) {
    const q = search.trim().toLowerCase();
    // 0300... is stored as 92300...
    const digits = q.replace(/\D/g, '').replace(/^0/, '');
    const found = customers.filter(
        (c) =>
            q === '' ||
            c.name.toLowerCase().includes(q) ||
            (c.area ?? '').toLowerCase().includes(q) ||
            (digits.length >= 3 && c.phone.includes(digits)),
    );

    return (
        <>
            <Input
                value={search}
                onChangeText={onSearch}
                placeholder="Search name, area or phone"
                accessibilityLabel="Search customers"
            />
            {found.slice(0, MAX_ROWS).map((customer) => (
                <Pressable
                    key={customer.id}
                    accessibilityRole="button"
                    accessibilityLabel={customer.name}
                    onPress={() => onChoose(customer)}
                    style={styles.row}
                >
                    <View style={{ flex: 1 }}>
                        <Text style={styles.name}>{customer.name}</Text>
                        <Text style={styles.hint}>
                            {[customer.area, customer.phone_display]
                                .filter(Boolean)
                                .join(' · ')}
                        </Text>
                        {customer.order_today && (
                            <Text style={styles.warn}>
                                {
                                    {
                                        mine: 'On your list today: press to change the order',
                                        elsewhere:
                                            'Has an order today, not on your list',
                                        delivered: 'Already delivered today',
                                    }[customer.order_today]
                                }
                            </Text>
                        )}
                    </View>
                    <Icon
                        name={
                            customer.order_today === 'mine'
                                ? 'pencil'
                                : 'chevron-right'
                        }
                        color={colors.muted}
                    />
                </Pressable>
            ))}
            {found.length === 0 && (
                <Text style={styles.hint}>
                    No customer found. Somebody new? Press “Random customer”.
                </Text>
            )}
            {found.length > MAX_ROWS && (
                <Text style={styles.hint}>
                    {found.length - MAX_ROWS} more. Type a name to find them.
                </Text>
            )}
        </>
    );
}

const styles = StyleSheet.create({
    hint: { fontSize: 15, color: colors.muted },
    warn: { fontSize: 15, fontWeight: '700', color: colors.orange },
    name: { fontSize: 18, fontWeight: '800', color: colors.text },
    big: { fontSize: 24, fontWeight: '700' },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
        padding: 14,
    },
    chosen: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderWidth: 2,
        borderColor: colors.navy,
        borderRadius: 12,
        padding: 14,
    },
    icon: { padding: 8 },
});
