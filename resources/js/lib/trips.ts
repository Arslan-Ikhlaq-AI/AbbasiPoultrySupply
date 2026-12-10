import { t } from '@/lib/i18n';
import type { Trip } from '@/types/app';

type TripLike = Pick<Trip, 'label' | 'shift' | 'shift_count'>;

/** True when more than one driver takes this vehicle out on the day. */
export const isShared = (trip: Pick<Trip, 'shift_count'>) =>
    (trip.shift_count ?? 1) > 1;

/** "Shift 2", or null when the vehicle has only this driver. */
export function shiftLabel(trip: Pick<Trip, 'shift' | 'shift_count'>) {
    return isShared(trip) ? t('Shift :shift', { shift: trip.shift }) : null;
}

/** "Bilal Ahmed · LEA-1234", with " · Shift 2" when the vehicle is shared. */
export function tripLabel(trip: TripLike) {
    const shift = shiftLabel(trip);

    return shift ? `${trip.label} · ${shift}` : trip.label;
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
