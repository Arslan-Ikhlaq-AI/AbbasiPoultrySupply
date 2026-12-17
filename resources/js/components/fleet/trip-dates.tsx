import { CalendarCheck, CalendarPlus } from 'lucide-react';
import { Pill } from '@/components/app';
import { formatDayShort } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { Trip } from '@/types/app';

/** The two dates of a trip: when it was made and when it delivers. */
export function TripDates({
    trip,
}: {
    trip: Pick<Trip, 'date' | 'created_date'>;
}) {
    return (
        <>
            <Pill tone="muted" icon={CalendarPlus}>
                {t('Created :date', {
                    date: formatDayShort(trip.created_date),
                })}
            </Pill>
            <Pill tone="info" icon={CalendarCheck}>
                {t('Delivers :date', { date: formatDayShort(trip.date) })}
            </Pill>
        </>
    );
}
