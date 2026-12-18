import { CheckCircle2, Clock, Flag, Smartphone } from 'lucide-react';
import { Pill } from '@/components/app';
import { t } from '@/lib/i18n';
import type { Trip } from '@/types/app';

/**
 * Planned (nothing given yet) -> With driver (work is on the phone) -> Done
 * (everything delivered) -> Ended (off the driver's app).
 */
export function TripStatusPill({
    trip,
}: {
    trip: Pick<Trip, 'status' | 'ended_at'>;
}) {
    return trip.ended_at ? (
        <Pill tone="good" icon={Flag}>
            {t('Ended')}
        </Pill>
    ) : trip.status === 'completed' ? (
        <Pill tone="good" icon={CheckCircle2}>
            {t('Done')}
        </Pill>
    ) : trip.status === 'dispatched' ? (
        <Pill tone="info" icon={Smartphone}>
            {t('With driver')}
        </Pill>
    ) : (
        <Pill tone="muted" icon={Clock}>
            {t('Planned')}
        </Pill>
    );
}
