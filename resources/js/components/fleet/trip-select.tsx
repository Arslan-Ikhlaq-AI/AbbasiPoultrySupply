import { useState } from 'react';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { t } from '@/lib/i18n';
import { tripLabel } from '@/lib/trips';
import type { Trip } from '@/types/app';

/** One of the day's trips that are still running. `nobody` allows "nobody yet". */
export function TripSelect({
    id,
    name,
    trips,
    except,
    nobody = false,
    hint,
    onChange,
}: {
    id?: string;
    name: string;
    trips: Trip[];
    /** This trip cannot be chosen. */
    except?: number | null;
    nobody?: boolean;
    /** Said behind a trip, e.g. how much room it has. */
    hint?: (trip: Trip) => string | null;
    onChange?: (tripId: number | null) => void;
}) {
    const options = trips.filter((o) => o.id !== except && !o.ended_at);
    const [value, setValue] = useState(nobody ? 'nobody' : '');

    return (
        <>
            <input
                type="hidden"
                name={name}
                value={value === 'nobody' ? '' : value}
            />
            <Select
                value={value}
                onValueChange={(next) => {
                    setValue(next);
                    onChange?.(next === 'nobody' ? null : Number(next));
                }}
            >
                <SelectTrigger id={id} className="h-12 w-full">
                    <SelectValue placeholder={t('Choose a trip')} />
                </SelectTrigger>
                <SelectContent>
                    {nobody && (
                        <SelectItem value="nobody">
                            {t('Nobody yet')}
                        </SelectItem>
                    )}
                    {options.map((trip) => (
                        <SelectItem key={trip.id} value={String(trip.id)}>
                            {[tripLabel(trip), hint?.(trip)]
                                .filter(Boolean)
                                .join(' · ')}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </>
    );
}
