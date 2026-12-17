import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Field, Segmented } from '@/components/app';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { t } from '@/lib/i18n';
import type { RouteStop } from '@/types/app';
import { RouteRoad } from './route-road';
import type { RoadStop } from './route-road';

/**
 * On the customer form: where does this customer come on the delivery route?
 * Shows the stop before and the stop after, and moves along as it changes.
 * Submits "route_position" (empty = not on the route).
 */
export function RoutePlacePicker({
    route,
    name,
    defaultPlace,
    error,
}: {
    /** Everyone else on the route, first stop first. */
    route: RouteStop[];
    /** What is typed in the name box so far. */
    name: string;
    /** 1 = first; null = not on the route. */
    defaultPlace: number | null;
    error?: string;
}) {
    const last = route.length + 1;
    const [place, setPlace] = useState(defaultPlace);
    const move = (to: number) => setPlace(Math.min(Math.max(1, to), last));

    // The neighbours and this customer; id 0 is this one.
    const around: RoadStop[] =
        place === null
            ? []
            : [
                  ...route
                      .slice(Math.max(0, place - 2), place - 1)
                      .map((s) => neighbour(s, place - 1)),
                  {
                      id: 0,
                      title: name.trim() || t('This customer'),
                      number: place,
                      highlight: true,
                  },
                  ...route
                      .slice(place - 1, place)
                      .map((s) => neighbour(s, place + 1)),
              ];

    return (
        <div className="grid grid-cols-1 gap-4">
            <input type="hidden" name="route_position" value={place ?? ''} />

            <Segmented
                label={t('Place on the delivery route')}
                value={place === null ? 'off' : 'on'}
                onChange={(value) =>
                    setPlace(value === 'on' ? (defaultPlace ?? last) : null)
                }
                options={[
                    { value: 'on', label: t('On the route') },
                    { value: 'off', label: t('Not on the route') },
                ]}
                className="justify-self-start"
            />

            {place === null ? (
                <p className="text-sm text-muted-foreground">
                    {t(
                        'Their deliveries come last on every trip, until you give them a place.',
                    )}
                </p>
            ) : (
                <>
                    <div className="grid gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
                        <Field label={t('Route number')} error={error}>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    disabled={place <= 1}
                                    onClick={() => move(place - 1)}
                                    className="size-12 rounded-xl"
                                    aria-label={t('One earlier')}
                                >
                                    <Minus />
                                </Button>
                                <span
                                    className="min-w-16 text-center text-3xl font-extrabold tabular-nums"
                                    aria-live="polite"
                                >
                                    {place}
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    disabled={place >= last}
                                    onClick={() => move(place + 1)}
                                    className="size-12 rounded-xl"
                                    aria-label={t('One later')}
                                >
                                    <Plus />
                                </Button>
                            </div>
                        </Field>
                        <Field label={t('Who do you visit just before them?')}>
                            <Select
                                value={String(place)}
                                onValueChange={(value) => move(Number(value))}
                            >
                                <SelectTrigger className="w-full text-base data-[size=default]:h-12">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem
                                        value="1"
                                        className="py-2.5 text-base"
                                    >
                                        {t('Nobody, they are the first stop')}
                                    </SelectItem>
                                    {route.map((stop, i) => (
                                        <SelectItem
                                            key={stop.id}
                                            value={String(i + 2)}
                                            className="py-2.5 text-base"
                                        >
                                            {i + 1}. {stop.name}
                                            {stop.area && ` · ${stop.area}`}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                    </div>

                    <div className="route-ground rounded-2xl border pt-5">
                        <RouteRoad
                            stops={around}
                            warehouse={place === 1}
                            finish={place === last}
                            minCell={88}
                            label={t('Stop :number of :count on the route', {
                                number: place,
                                count: last,
                            })}
                        />
                    </div>
                </>
            )}
        </div>
    );
}

const neighbour = (stop: RouteStop, number: number): RoadStop => ({
    id: stop.id,
    title: stop.name,
    subtitle: stop.area ?? stop.address,
    number,
});
