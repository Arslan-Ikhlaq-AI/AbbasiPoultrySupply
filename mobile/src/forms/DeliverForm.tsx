import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import {
    deliveryQuantity,
    deliveryWeight,
    fromBase,
    isFinished,
    parseNumber,
    rupees,
    toBase,
    typeLabel,
    unitFor,
    vehicleGapText,
    weighedBase,
    weightRule,
} from '../format';
import { colors } from '../theme';
import type { Order, TypeStock } from '../types';
import {
    Button,
    Choices,
    ErrorNote,
    Icon,
    Input,
    Label,
    QuantityField,
    Sheet,
    TypeBadge,
    useSave,
} from '../ui';
import type { Quantity } from '../ui';

export function DeliverForm({
    order,
    stock,
    others,
    onClose,
    onSaved,
}: {
    order: Order;
    /** What is on the vehicle now. Missing from a server older than the app: then only the server checks. */
    stock?: TypeStock[];
    /** The stops on this trip: says who got more or less than ordered. */
    others: Order[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();

    /** What is left of this type in the vehicle (null = not known). */
    const inVehicle = (item: Order['items'][number]): number | null => {
        const row = stock?.find((s) => s.poultry_type === item.poultry_type);

        return row ? Math.max(0, row.on_vehicle) : null;
    };

    const [values, setValues] = useState<Record<number, Quantity>>(() =>
        Object.fromEntries(
            order.items.map((item) => [
                item.id,
                {
                    text: String(
                        fromBase(
                            // Not more than there is, when there is less than ordered.
                            Math.min(item.quantity, inVehicle(item) || item.quantity),
                            unitFor(item.poultry_type),
                        ),
                    ),
                    unit: unitFor(item.poultry_type),
                },
            ]),
        ),
    );
    // Ticked when the vehicle is empty: what it should still have is weight loss.
    const [emptied, setEmptied] = useState<Record<number, boolean>>({});
    // Typed over by the driver; missing = what the numbers say.
    const [losses, setLosses] = useState<Record<number, string>>({});
    const [rates, setRates] = useState<Record<number, string>>({});
    const [billText, setBillText] = useState<string | null>(
        order.manual_amount == null ? null : String(order.manual_amount),
    );
    const [money, setMoney] = useState('');
    const [method, setMethod] = useState<'cash' | 'easypaisa' | 'jazzcash'>(
        'cash',
    );

    /** What was typed for a line, as it is stored (null while it is not a number). */
    const given = (item: Order['items'][number]): number | null => {
        const typed = parseNumber(values[item.id].text);

        return typed === null
            ? null
            : weighedBase(
                  item.poultry_type,
                  typed,
                  values[item.id].unit,
                  item.kg_per_maund,
              );
    };

    /** How much less than the order (0 when it is all there). */
    const short = (item: Order['items'][number]): number => {
        const base = given(item);

        return base === null ? 0 : Math.max(0, item.quantity - base);
    };

    const sameType = (item: Order['items'][number]) =>
        order.items.filter((i) => i.poultry_type === item.poultry_type);

    /** What the vehicle should still have of this type after this delivery (0 when not known). */
    const leftAfter = (item: Order['items'][number]): number => {
        const left =
            (inVehicle(item) ?? 0) -
            sameType(item).reduce((sum, i) => sum + (given(i) ?? 0), 0);

        return left > 0.02 ? left : 0;
    };

    /**
     * This is the last customer for this type and by the numbers there is still
     * some in the vehicle: it is there, or it is weight loss.
     */
    const isLeftOver = (item: Order['items'][number]): boolean => {
        const row = stock?.find((s) => s.poultry_type === item.poultry_type);
        const lines = sameType(item);

        return (
            row !== undefined &&
            given(item) !== null &&
            // Two lines of one type share what is left: asked once.
            lines[0].id === item.id &&
            row.to_deliver - lines.reduce((sum, i) => sum + i.quantity, 0) <=
                0.02 &&
            leftAfter(item) > 0
        );
    };

    /**
     * The driver is asked if the vehicle is empty. Not when it is empty by the
     * numbers too: then what is short went to the customers before, it is not
     * weight loss.
     */
    const asks = (item: Order['items'][number]): boolean =>
        isLeftOver(item) ||
        (short(item) > 0.01 &&
            (inVehicle(item) === null || leftAfter(item) > 0));

    /** The vehicle has more or less than this order, said once per type. */
    const gapText = (item: Order['items'][number]): string | null =>
        sameType(item)[0].id === item.id
            ? vehicleGapText(
                  order,
                  stock?.find((s) => s.poultry_type === item.poultry_type),
                  others,
              )
            : null;

    /** All that is left goes to this customer. */
    const giveAll = (item: Order['items'][number]) => {
        const unit = unitFor(item.poultry_type);
        const all = Number(((given(item) ?? 0) + leftAfter(item)).toFixed(2));

        setValues((v) => ({
            ...v,
            [item.id]: { text: String(fromBase(all, unit)), unit },
        }));
    };

    /** Why this line cannot be saved: more than the vehicle has. The server checks the same. */
    const tooMuch = (item: Order['items'][number]): string | null => {
        const left = inVehicle(item);
        const total = order.items
            .filter((i) => i.poultry_type === item.poultry_type)
            .reduce((sum, i) => sum + (given(i) ?? 0), 0);

        // A few grams of rounding between maund and kg are fine.
        if (left === null || Number((total - left).toFixed(2)) <= 0.02) {
            return null;
        }

        const type = typeLabel(item.poultry_type);

        return left < 0.01
            ? `There is no ${type} left in the vehicle.`
            : `Only ${deliveryQuantity(item.poultry_type, left, item.kg_per_maund)} of ${type} is left in the vehicle. You cannot deliver more.`;
    };

    /** The rate as people say it: per maund for broiler, before any discount. */
    const rateText = (item: Order['items'][number]): string =>
        rates[item.id] ??
        (item.rate === null
            ? ''
            : String(
                  Number(
                      toBase(item.rate, unitFor(item.poultry_type)).toFixed(2),
                  ),
              ));

    /** The typed rate per kg / piece; undefined = not changed, null = not a number. */
    const newRate = (item: Order['items'][number]): number | null | undefined => {
        if (rates[item.id] === undefined) {
            return undefined;
        }

        const typed = parseNumber(rates[item.id]);

        return typed === null
            ? null
            : Number(
                  (typed / toBase(1, unitFor(item.poultry_type))).toFixed(4),
              );
    };

    /** What the customer pays per kg / piece. */
    const netRate = (item: Order['items'][number]): number => {
        const rate = newRate(item);

        return rate === undefined
            ? (item.net_rate ?? item.rate ?? 0)
            : Math.max(0, (rate ?? 0) - (item.discount ?? 0));
    };

    /** The weight loss, in kg on the scale: what the vehicle should still have after this, or else what is short. */
    const lossText = (item: Order['items'][number]): string =>
        losses[item.id] ??
        String(
            Number(
                deliveryWeight(
                    item.poultry_type,
                    leftAfter(item) || short(item),
                    item.kg_per_maund,
                ).toFixed(2),
            ),
        );

    const broiler = order.items.find((i) => i.poultry_type === 'broiler');

    // By the rate; the driver can type another amount over it.
    const bill = order.items.reduce(
        (sum, item) => sum + (given(item) ?? 0) * netRate(item),
        0,
    );

    const submit = () => {
        const amount = money.trim() === '' ? 0 : parseNumber(money);

        if (order.items.some((item) => given(item) === null)) {
            return fail('Enter how much you delivered.');
        }

        const extra = order.items.map(tooMuch).find((message) => message !== null);

        if (extra) {
            return fail(extra);
        }

        if (order.items.some((item) => newRate(item) === null)) {
            return fail('Enter the rate.');
        }

        if (
            order.items.some(
                (item) =>
                    asks(item) &&
                    emptied[item.id] &&
                    parseNumber(lossText(item)) === null,
            )
        ) {
            return fail('Enter the weight loss, or 0.');
        }

        const typedBill = billText === null ? null : parseNumber(billText);

        if (billText !== null && typedBill === null) {
            return fail('Enter the bill.');
        }

        if (amount === null) {
            return fail('Enter the money received, or leave it empty.');
        }

        const items = order.items.map((item) => {
            const { text, unit } = values[item.id];
            const typed = parseNumber(text) ?? 0;
            const nothing_left = asks(item) && !!emptied[item.id];

            const rate = newRate(item);
            const extras = {
                nothing_left,
                ...(nothing_left && {
                    lost_weight: parseNumber(lossText(item)) ?? 0,
                }),
                ...(typeof rate === 'number' && { rate }),
            };

            // Broiler typed in kg is weight on the customer's scale.
            return unit === 'kg' && unitFor(item.poultry_type) === 'maund'
                ? { id: item.id, delivered_weight: typed, ...extras }
                : { id: item.id, delivered_quantity: typed, unit, ...extras };
        });

        void save(
            () =>
                api.deliver(order.id, {
                    items,
                    ...(typedBill !== null
                        ? { manual_bill: true, bill_amount: typedBill }
                        : { manual_bill: false }),
                    amount_collected: amount,
                    method,
                }),
            onSaved,
        );
    };

    // Another part of the order is still on the road: what is short here goes with it.
    const nextPart = order.split?.others.find((o) => !isFinished(o.status));

    return (
        <Sheet
            title="Delivered"
            subtitle={`${order.customer.name} · order ${order.number}`}
            onClose={onClose}
        >
            {nextPart && order.items.some((item) => short(item) > 0.02) && (
                <Text style={styles.ordered}>
                    {`If the vehicle has no more, ${nextPart.driver ?? 'another driver'} brings what is missing. The loss stays with your trip.`}
                </Text>
            )}
            {order.items.map((item) => (
                <View key={item.id} style={{ gap: 10 }}>
                    <View style={styles.between}>
                        <TypeBadge type={item.poultry_type} />
                        <Text style={styles.ordered}>
                            Ordered{' '}
                            {deliveryQuantity(
                                item.poultry_type,
                                item.quantity,
                                item.kg_per_maund,
                            )}
                        </Text>
                    </View>
                    {gapText(item) !== null && (
                        <View style={styles.gap}>
                            <Text style={styles.gapText}>{gapText(item)}</Text>
                            {isLeftOver(item) && (
                                <Button
                                    label="Give all of it to this customer"
                                    tone="plain"
                                    onPress={() => giveAll(item)}
                                />
                            )}
                        </View>
                    )}
                    <QuantityField
                        delivery
                        weigh
                        kgPerMaund={item.kg_per_maund}
                        type={item.poultry_type}
                        value={values[item.id]}
                        onChange={(value) =>
                            setValues((all) => ({ ...all, [item.id]: value }))
                        }
                    />
                    {inVehicle(item) !== null && (
                        <Text
                            style={[
                                styles.ordered,
                                tooMuch(item) !== null && styles.tooMuch,
                            ]}
                        >
                            {tooMuch(item) ??
                                `In the vehicle: ${deliveryQuantity(
                                    item.poultry_type,
                                    inVehicle(item),
                                    item.kg_per_maund,
                                )}`}
                        </Text>
                    )}
                    {asks(item) && (
                        <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: !!emptied[item.id] }}
                            onPress={() =>
                                setEmptied((all) => ({
                                    ...all,
                                    [item.id]: !all[item.id],
                                }))
                            }
                            style={[
                                styles.tick,
                                emptied[item.id] && styles.tickOn,
                            ]}
                        >
                            <Icon
                                name={
                                    emptied[item.id]
                                        ? 'checkbox-marked'
                                        : 'checkbox-blank-outline'
                                }
                                color={
                                    emptied[item.id]
                                        ? colors.orange
                                        : colors.muted
                                }
                            />
                            <View style={{ flex: 1 }}>
                                <Text style={styles.tickTitle}>
                                    {isLeftOver(item)
                                        ? `The vehicle is empty: ${missing(item, leftAfter(item))} is weight loss`
                                        : `The vehicle had no more (${missing(item, short(item))} short)`}
                                </Text>
                                <Text style={styles.ordered}>
                                    {isLeftOver(item)
                                        ? `By the numbers ${missing(item, leftAfter(item))} should still be in the vehicle. Leave this open if it is there: it goes back to the warehouse.`
                                        : 'What is missing is saved as weight loss. Leave this open if the rest is still in the vehicle.'}
                                </Text>
                            </View>
                        </Pressable>
                    )}
                    {asks(item) && !!emptied[item.id] && (
                        <View style={{ gap: 6 }}>
                            <Label>
                                Weight loss (
                                {unitFor(item.poultry_type) === 'piece'
                                    ? 'pcs'
                                    : 'kg'}
                                )
                            </Label>
                            <Input
                                value={lossText(item)}
                                onChangeText={(text) =>
                                    setLosses((all) => ({
                                        ...all,
                                        [item.id]: text,
                                    }))
                                }
                                keyboardType="decimal-pad"
                                selectTextOnFocus
                                accessibilityLabel="Weight loss"
                                style={styles.number}
                            />
                            <Text style={styles.ordered}>
                                Change it if the loss was different. The rest
                                stays in the vehicle.
                            </Text>
                        </View>
                    )}
                    <Label>
                        Rate (Rs per{' '}
                        {unitFor(item.poultry_type) === 'piece'
                            ? 'piece'
                            : unitFor(item.poultry_type)}
                        )
                    </Label>
                    <Input
                        value={rateText(item)}
                        onChangeText={(text) =>
                            setRates((all) => ({ ...all, [item.id]: text }))
                        }
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        accessibilityLabel={`${typeLabel(item.poultry_type)} rate`}
                        style={styles.number}
                    />
                    {!!item.discount && (
                        <Text style={styles.ordered}>
                            The discount of{' '}
                            {rupees(
                                toBase(item.discount, unitFor(item.poultry_type)),
                            )}{' '}
                            still comes off.
                        </Text>
                    )}
                </View>
            ))}

            {broiler && (
                <Text style={styles.ordered}>
                    {weightRule(broiler.kg_per_maund)} The bill is for the full maund.
                </Text>
            )}

            <Label>Bill</Label>
            <Input
                value={billText ?? String(Math.round(bill))}
                onChangeText={setBillText}
                keyboardType="decimal-pad"
                selectTextOnFocus
                accessibilityLabel="Bill"
                style={{ fontSize: 24, fontWeight: '700' }}
            />
            {billText === null ? (
                <Text style={styles.ordered}>
                    Worked out from the rate. Type another amount to change it.
                </Text>
            ) : (
                <Pressable
                    accessibilityRole="button"
                    onPress={() => setBillText(null)}
                    style={styles.byRate}
                >
                    <Text style={styles.byRateText}>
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
                style={{ fontSize: 24, fontWeight: '700' }}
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
                label="Save delivery"
                icon="check"
                tone="good"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}

/** "8 kg", "5 pcs": what is short or left over, as the customer counts it. */
function missing(item: Order['items'][number], base: number) {
    const unit = unitFor(item.poultry_type);

    return unit === 'piece'
        ? `${base} pcs`
        : `${Number(deliveryWeight(item.poultry_type, base, item.kg_per_maund).toFixed(2))} kg`;
}

const styles = StyleSheet.create({
    between: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    ordered: { fontSize: 15, color: colors.muted, flexShrink: 1 },
    tooMuch: { color: colors.bad, fontWeight: '700' },
    number: { fontSize: 20, fontWeight: '700' },
    byRate: { paddingVertical: 8 },
    byRateText: { fontSize: 16, fontWeight: '700', color: colors.orange },
    gap: {
        gap: 10,
        borderWidth: 1,
        borderColor: colors.orange,
        borderRadius: 12,
        padding: 12,
    },
    gapText: { fontSize: 16, fontWeight: '600', color: colors.text },
    tick: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
        padding: 12,
    },
    tickOn: { borderColor: colors.orange },
    tickTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
});
