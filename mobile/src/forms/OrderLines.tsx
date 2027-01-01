import { StyleSheet, Text, View } from 'react-native';
import {
    deliveryQuantity,
    parseNumber,
    toBase,
    typeLabel,
    unitFor,
    weighedBase,
} from '../format';
import { colors } from '../theme';
import type { PoultryType, TypeStock } from '../types';
import { Input, Label, QuantityField, TypeBadge } from '../ui';
import type { Quantity } from '../ui';

/** One type on the form. An empty quantity = the customer does not take it. */
export type Line = {
    key: string;
    /** The line of the order it changes; missing = new. */
    id?: number;
    type: PoultryType;
    value: Quantity;
    kgPerMaund?: number;
};

/** What was typed, as it is stored (kg / pieces): 0 = left empty, null = not a number. */
export function lineQuantity(line: Line): number | null {
    if (line.value.text.trim() === '') {
        return 0;
    }

    const typed = parseNumber(line.value.text);

    return typed === null
        ? null
        : Number(
              weighedBase(
                  line.type,
                  typed,
                  line.value.unit,
                  line.kgPerMaund,
              ).toFixed(2),
          );
}

/** The lines that have a quantity, as the server takes them. */
export function linesToSend(lines: Line[]) {
    return lines
        .filter((line) => (lineQuantity(line) ?? 0) > 0)
        .map((line) => ({
            ...(line.id !== undefined && { id: line.id }),
            poultry_type: line.type,
            quantity: lineQuantity(line) ?? 0,
            // The stored unit: a maund is 40 kg.
            unit:
                unitFor(line.type) === 'piece'
                    ? ('piece' as const)
                    : ('kg' as const),
        }));
}

/** A quantity box for every type, with what is in the vehicle. */
export function OrderLines({
    lines,
    stock,
    rates,
    onChange,
    onRate,
}: {
    lines: Line[];
    stock: TypeStock[];
    /** The rate as people say it (per maund for broiler). Left out = no rate boxes. */
    rates?: Partial<Record<PoultryType, string>>;
    onChange: (lines: Line[]) => void;
    onRate?: (type: PoultryType, text: string) => void;
}) {
    return (
        <>
            {lines.map((line) => {
                const row = stock.find((s) => s.poultry_type === line.type);
                const unit = unitFor(line.type);

                return (
                    <View key={line.key} style={styles.box}>
                        <View style={styles.between}>
                            <TypeBadge type={line.type} />
                            <Text style={styles.hint}>
                                In the vehicle:{' '}
                                {deliveryQuantity(
                                    line.type,
                                    Math.max(0, row?.on_vehicle ?? 0),
                                    line.kgPerMaund,
                                )}
                            </Text>
                        </View>
                        {onRate && (row?.to_deliver ?? 0) > 0 && (
                            <Text style={styles.warn}>
                                {deliveryQuantity(line.type, row!.to_deliver)}{' '}
                                is for the orders on your list.
                            </Text>
                        )}
                        <QuantityField
                            delivery
                            weigh
                            kgPerMaund={line.kgPerMaund}
                            type={line.type}
                            value={line.value}
                            onChange={(value) =>
                                onChange(
                                    lines.map((l) =>
                                        l.key === line.key
                                            ? { ...l, value }
                                            : l,
                                    ),
                                )
                            }
                        />
                        {onRate && lineQuantity(line) !== 0 && (
                            <>
                                <Label>
                                    Rate (Rs per{' '}
                                    {unit === 'piece' ? 'piece' : unit})
                                </Label>
                                <Input
                                    value={rates?.[line.type] ?? ''}
                                    onChangeText={(text) =>
                                        onRate(line.type, text)
                                    }
                                    keyboardType="decimal-pad"
                                    selectTextOnFocus
                                    accessibilityLabel={`${typeLabel(line.type)} rate`}
                                    style={{ fontSize: 20, fontWeight: '700' }}
                                />
                            </>
                        )}
                    </View>
                );
            })}
        </>
    );
}

/** A typed rate per kg / piece; null = not a number. */
export function baseRate(type: PoultryType, text: string): number | null {
    const typed = parseNumber(text);

    return typed === null
        ? null
        : Number((typed / toBase(1, unitFor(type))).toFixed(4));
}

const styles = StyleSheet.create({
    box: {
        gap: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        padding: 14,
    },
    between: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    hint: { fontSize: 15, color: colors.muted, flexShrink: 1 },
    warn: { fontSize: 15, fontWeight: '600', color: colors.orange },
});
