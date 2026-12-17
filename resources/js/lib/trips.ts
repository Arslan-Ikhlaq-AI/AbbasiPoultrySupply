import { formatDayShort } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { Trip } from '@/types/app';

type TripLike = Pick<
    Trip,
    'date' | 'label' | 'shift' | 'shift_count' | 'trip_number'
>;

/** True when more than one driver takes this vehicle out on the day. */
export const isShared = (trip: Pick<Trip, 'shift_count'>) =>
    (trip.shift_count ?? 1) > 1;

/** "Shift 2", or null when the vehicle has only this driver. */
export function shiftLabel(trip: Pick<Trip, 'shift' | 'shift_count'>) {
    return isShared(trip) ? t('Shift :shift', { shift: trip.shift }) : null;
}

/**
 * "Bilal Ahmed · LEA-1234", with " · Shift 2" when the vehicle is shared,
 * and "Trip 1 · " in front where the trip number is known. Give the day of the
 * page to add the delivery date of trips that deliver on another day.
 */
export function tripLabel(trip: TripLike, day?: string) {
    return [
        trip.trip_number
            ? t('Trip :number', { number: trip.trip_number })
            : null,
        trip.label,
        shiftLabel(trip),
        day && trip.date !== day
            ? t('Delivers :date', { date: formatDayShort(trip.date) })
            : null,
    ]
        .filter(Boolean)
        .join(' · ');
}

/**
 * The trips as the office sees them: one vehicle on one delivery day, with its
 * drivers in the order they take it.
 */
export function groupTrips<T extends Trip>(trips: T[]): T[][] {
    const groups = new Map<string, T[]>();

    for (const trip of trips) {
        const key = `${trip.date}-${trip.vehicle.id}`;
        groups.set(key, [...(groups.get(key) ?? []), trip]);
    }

    return [...groups.values()]
        .map((group) => group.sort((a, b) => a.shift - b.shift || a.id - b.id))
        .sort(
            ([a], [b]) =>
                a.date.localeCompare(b.date) ||
                (a.trip_number ?? a.id) - (b.trip_number ?? b.id),
        );
}

/**
 * The driver before and after this one on the same vehicle that day.
 */
export function neighbours<T extends Trip>(trip: T, trips: T[]) {
    const same = trips
        .filter((o) => o.vehicle.id === trip.vehicle.id)
        .sort((a, b) => a.shift - b.shift || a.id - b.id);
    const at = same.findIndex((o) => o.id === trip.id);

    return {
        previous: at > 0 ? same[at - 1] : null,
        next: at >= 0 && at < same.length - 1 ? same[at + 1] : null,
    };
}
