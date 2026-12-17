import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { fromBase, parseNumber, quantity, typeLabel, unitFor } from '../format';
import { colors } from '../theme';
import type { TripWork } from '../types';
import {
    Button,
    ErrorNote,
    Icon,
    QuantityField,
    Sheet,
    TypeBadge,
    useSave,
} from '../ui';

/** The end of the trip: empty the vehicle in the warehouse. Only then can the trip end. */
export function UnloadForm({
    work,
    onClose,
    onSaved,
}: {
    work: TripWork;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    // As it was when the form opened; a refresh must not change what was typed.
    const [rows, setRows] = useState(() =>
        stockLeft(work).map((row) => ({
            type: row.poultry_type,
            left: row.on_vehicle,
            value: {
                text: String(
                    fromBase(row.on_vehicle, unitFor(row.poultry_type)),
                ),
                unit: unitFor(row.poultry_type),
            },
        })),
    );

    const submit = () => {
        const items = rows.map((row) => ({
            poultry_type: row.type,
            quantity: parseNumber(row.value.text),
            unit: row.value.unit,
        }));
        const empty = items.find((item) => item.quantity === null);

        if (empty) {
            return fail(
                `Enter how much ${typeLabel(empty.poultry_type)} you unloaded (0 if nothing is left).`,
            );
        }

        void save(
            () =>
                api.unload(
                    work.trip.id,
                    items.map((item) => ({
                        ...item,
                        quantity: item.quantity ?? 0,
                    })),
                ),
            onSaved,
        );
    };

    return (
        <Sheet
            title="Unload in the warehouse"
            subtitle={work.trip.vehicle.plate_number}
            onClose={onClose}
        >
            <Text style={styles.text}>
                Give what is left in the vehicle to the warehouse and write how
                much came off.
            </Text>
            {rows.map((row, i) => (
                <View key={row.type} style={styles.box}>
                    <View style={styles.between}>
                        <TypeBadge type={row.type} />
                        <Text style={styles.left}>
                            In vehicle: {quantity(row.type, row.left)}
                        </Text>
                    </View>
                    <QuantityField
                        type={row.type}
                        value={row.value}
                        onChange={(value) =>
                            setRows((all) =>
                                all.map((r, at) =>
                                    at === i ? { ...r, value } : r,
                                ),
                            )
                        }
                    />
                </View>
            ))}
            <View style={styles.hint}>
                <Icon name="information-outline" color={colors.muted} />
                <Text style={[styles.text, { flex: 1 }]}>
                    If it is less, the difference is saved as lost.
                </Text>
            </View>
            <ErrorNote message={error} />
            <Button
                label="Unloaded"
                icon="warehouse"
                tone="good"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}

/** What has to be unloaded before the trip can end. */
export function stockLeft(work: TripWork) {
    return (
        work.vehicle_stock?.types.filter((row) => row.on_vehicle >= 0.01) ?? []
    );
}

const styles = StyleSheet.create({
    text: { fontSize: 16, color: colors.muted },
    box: {
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        gap: 12,
    },
    between: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    left: { fontSize: 17, fontWeight: '700', color: colors.text },
    hint: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
