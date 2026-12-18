import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import {
    dayLabel,
    deliveryQuantity,
    fromBase,
    parseNumber,
    rupees,
    typeLabel,
    unitFor,
} from '../format';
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

/**
 * The end of the trip, in one step. A last look at the trip; when something is
 * still in the vehicle the driver gives it back in the warehouse and writes how
 * much came off (already filled in). With a driver after this one, what is left
 * stays in the vehicle for them. Then the trip leaves the app.
 */
export function EndTripForm({
    work,
    onClose,
    onSaved,
}: {
    work: TripWork;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, fail, save } = useSave();
    const { trip, summary } = work;
    const left = stockLeft(work);
    const unloading = left.length > 0 && !work.next_driver;
    // As it was when the form opened; a refresh must not change what was typed.
    const [rows, setRows] = useState(() =>
        left.map((row) => ({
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
        if (!unloading) {
            return void save(() => api.endTrip(trip.id), onSaved);
        }

        const empty = rows.find((row) => parseNumber(row.value.text) === null);

        if (empty) {
            return fail(
                `Enter how much ${typeLabel(empty.type)} you gave back (0 if nothing is left).`,
            );
        }

        const items = rows.map((row) => {
            const typed = parseNumber(row.value.text) ?? 0;

            // Broiler typed in kg is weight on the scale as it came off.
            return row.value.unit === 'kg' && unitFor(row.type) === 'maund'
                ? { poultry_type: row.type, weight: typed }
                : {
                      poultry_type: row.type,
                      quantity: typed,
                      unit: row.value.unit,
                  };
        });

        void save(() => api.endTrip(trip.id, items), onSaved);
    };

    return (
        <Sheet
            title="End trip"
            subtitle={`${trip.vehicle.plate_number} · ${dayLabel(trip.date)}`}
            onClose={onClose}
        >
            <View style={styles.box}>
                <Line
                    label="Collected"
                    value={`${summary.pickups_done} / ${summary.pickups_total}`}
                />
                <Line
                    label="Finished"
                    value={`${summary.deliveries_done} / ${summary.deliveries_total}`}
                />
                <Line label="Money" value={rupees(summary.cash_collected)} />
            </View>

            {unloading ? (
                <>
                    <Text style={styles.text}>
                        This is still in the vehicle. Give it back in the
                        warehouse. Change the number only if less came off.
                    </Text>
                    {rows.map((row, i) => (
                        <View key={row.type} style={styles.box}>
                            <View style={styles.between}>
                                <TypeBadge type={row.type} />
                                <Text style={styles.left}>
                                    In vehicle:{' '}
                                    {deliveryQuantity(row.type, row.left)}
                                </Text>
                            </View>
                            <QuantityField
                                delivery
                                weigh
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
                            If it is less, the difference is saved as weight
                            loss.
                        </Text>
                    </View>
                </>
            ) : (
                <Text style={styles.text}>
                    {left.length > 0 && work.next_driver
                        ? `What is left stays in the vehicle for ${work.next_driver}: ${left
                              .map(
                                  (row) =>
                                      `${deliveryQuantity(row.poultry_type, row.on_vehicle)} ${typeLabel(row.poultry_type)}`,
                              )
                              .join(', ')}. `
                        : 'The vehicle is empty. '}
                </Text>
            )}
            <Text style={styles.text}>
                After this, the vendors and orders of this trip no longer show
                in the app.
            </Text>
            <ErrorNote message={error} />
            <Button
                label="End trip"
                icon="flag-checkered"
                tone="good"
                busy={busy}
                onPress={submit}
            />
        </Sheet>
    );
}

/** What is still in the vehicle at the end of the trip. */
export function stockLeft(work: TripWork) {
    return (
        work.vehicle_stock?.types.filter((row) => row.on_vehicle >= 0.01) ?? []
    );
}

function Line({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.between}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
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
    label: { fontSize: 16, color: colors.muted },
    value: { fontSize: 18, fontWeight: '800', color: colors.text },
    left: { fontSize: 17, fontWeight: '700', color: colors.text },
    text: { fontSize: 16, color: colors.muted },
    hint: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
