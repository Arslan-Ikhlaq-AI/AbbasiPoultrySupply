import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { dayLabel, rupees } from '../format';
import { colors } from '../theme';
import type { TripWork } from '../types';
import { Button, ErrorNote, Sheet, useSave } from '../ui';

/** Everything is done and the vehicle is empty: a last look at the trip, then it leaves the app. */
export function EndTripForm({
    work,
    onClose,
    onSaved,
}: {
    work: TripWork;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { busy, error, save } = useSave();
    const { trip, summary } = work;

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

            <Text style={styles.text}>
                The vehicle is empty. After this, the vendors and orders of this trip no longer show
                in the app.
            </Text>
            <ErrorNote message={error} />
            <Button
                label="End trip"
                icon="flag-checkered"
                tone="good"
                busy={busy}
                onPress={() => void save(() => api.endTrip(trip.id), onSaved)}
            />
        </Sheet>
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
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    label: { fontSize: 16, color: colors.muted },
    value: { fontSize: 18, fontWeight: '800', color: colors.text },
    text: { fontSize: 16, color: colors.muted },
});
