import {
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Hand,
    Play,
    X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isRtl, t } from '@/lib/i18n';
import { moveStop } from '@/lib/route-road';
import { cn } from '@/lib/utils';
import { RouteRoad } from './route-road';
import type { RoadHandle, RoadStop } from './route-road';

/**
 * The road with everything needed to change it: drag a stop, or press it and
 * use the buttons or type its new number. The parent keeps the list and saves it.
 */
export function RouteEditor({
    stops,
    onChange,
    onRemove,
    removeLabel,
    autoPlay = false,
    truckAt,
    tools,
    label,
}: {
    stops: RoadStop[];
    onChange: (stops: RoadStop[]) => void;
    /** Leave out when a stop cannot be taken off here. */
    onRemove?: (id: number) => void;
    removeLabel?: string;
    /** Send the truck along the road once, when it first shows. */
    autoPlay?: boolean;
    /** Where the truck is now, on a trip that has started (see RouteRoad). */
    truckAt?: number;
    /** Extra buttons next to "Play the route". */
    tools?: ReactNode;
    label: string;
}) {
    const road = useRef<RoadHandle>(null);
    const [selected, setSelected] = useState<number | null>(null);
    const index = stops.findIndex((s) => s.id === selected);
    const stop = index >= 0 ? stops[index] : null;
    const movable = stops.filter((s) => !s.fixed).length;

    useEffect(() => {
        if (!autoPlay) {
            return;
        }

        // Once the road is drawn and the stops are on it.
        const timer = setTimeout(() => road.current?.play(), 1300);

        return () => clearTimeout(timer);
    }, [autoPlay]);

    const move = (to: number) => {
        if (stop) {
            onChange(moveStop(stops, stop.id, to));
        }
    };

    return (
        <div className="grid min-w-0 grid-cols-1 gap-3">
            <div className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-2 shadow-sm backdrop-blur">
                {stop ? (
                    <div className="page-enter flex w-full flex-wrap items-center gap-2">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-orange text-base font-extrabold text-white tabular-nums">
                            {index + 1}
                        </span>
                        <div className="min-w-0 flex-1 basis-32">
                            <p
                                dir="auto"
                                className="w-fit max-w-full truncate text-sm font-bold"
                            >
                                {stop.title}
                            </p>
                            {stop.subtitle && (
                                <p
                                    dir="auto"
                                    className="w-fit max-w-full truncate text-xs text-muted-foreground"
                                >
                                    {stop.subtitle}
                                </p>
                            )}
                        </div>
                        {stop.fixed ? (
                            <p className="text-sm font-medium text-muted-foreground">
                                {t('Already done, so it stays where it is.')}
                            </p>
                        ) : (
                            <>
                                <div className="flex items-center gap-1">
                                    <Step
                                        icon={ChevronsLeft}
                                        label={t('Make it the first stop')}
                                        disabled={index === 0}
                                        onClick={() => move(0)}
                                    />
                                    <Step
                                        icon={ChevronLeft}
                                        label={t('One earlier')}
                                        disabled={index === 0}
                                        onClick={() => move(index - 1)}
                                    />
                                    <PlaceInput
                                        key={`${stop.id}-${index}`}
                                        place={index + 1}
                                        count={stops.length}
                                        onMove={(place) => move(place - 1)}
                                    />
                                    <Step
                                        icon={ChevronRight}
                                        label={t('One later')}
                                        disabled={index === stops.length - 1}
                                        onClick={() => move(index + 1)}
                                    />
                                    <Step
                                        icon={ChevronsRight}
                                        label={t('Make it the last stop')}
                                        disabled={index === stops.length - 1}
                                        onClick={() => move(stops.length - 1)}
                                    />
                                </div>
                                {onRemove && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => {
                                            onRemove(stop.id);
                                            setSelected(null);
                                        }}
                                        className="h-10 rounded-xl px-3 text-sm font-semibold text-destructive hover:text-destructive"
                                    >
                                        {removeLabel}
                                    </Button>
                                )}
                            </>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelected(null)}
                            className="size-10 rounded-xl"
                            aria-label={t('Close')}
                        >
                            <X />
                        </Button>
                    </div>
                ) : (
                    <>
                        <p className="flex min-w-0 flex-1 basis-56 items-center gap-2 px-2 text-sm font-medium text-muted-foreground">
                            <Hand
                                className="size-4.5 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            {movable > 1
                                ? t(
                                      'Hold a number and drag it to its new place, or press it to type the place.',
                                  )
                                : t('This is the route the driver will take.')}
                        </p>
                        {tools}
                        <Button
                            type="button"
                            variant="outline"
                            disabled={stops.length === 0}
                            onClick={() => road.current?.play()}
                            className="h-10 rounded-xl px-4 font-semibold motion-reduce:hidden"
                        >
                            <Play
                                className={cn(
                                    'fill-current',
                                    isRtl && '-scale-x-100',
                                )}
                            />
                            {t('Play the route')}
                        </Button>
                    </>
                )}
            </div>

            <div className="route-ground rounded-2xl border px-1 pt-6 sm:px-3">
                <RouteRoad
                    ref={road}
                    stops={stops}
                    onReorder={onChange}
                    selected={selected}
                    onSelect={(id) =>
                        setSelected((now) => (now === id ? null : id))
                    }
                    truckAt={truckAt}
                    label={label}
                />
            </div>

            <p className="sr-only" role="status">
                {stop &&
                    t('Stop :number: :name', {
                        number: index + 1,
                        name: stop.title,
                    })}
            </p>
        </div>
    );
}

function Step({
    icon: Icon,
    label,
    ...props
}: {
    icon: typeof ChevronLeft;
    label: string;
    disabled: boolean;
    onClick: () => void;
}) {
    return (
        <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-10 rounded-xl"
            aria-label={label}
            title={label}
            {...props}
        >
            <Icon className="rtl:-scale-x-100" />
        </Button>
    );
}

/** The stop's number; type another one and press Enter. */
function PlaceInput({
    place,
    count,
    onMove,
}: {
    place: number;
    count: number;
    onMove: (place: number) => void;
}) {
    const [value, setValue] = useState(String(place));

    const commit = () => {
        const typed = Math.round(Number(value));

        if (!Number.isFinite(typed) || value.trim() === '') {
            setValue(String(place));
        } else if (typed !== place) {
            onMove(Math.min(Math.max(1, typed), count));
        }
    };

    return (
        <Input
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
            onFocus={(e) => e.target.select()}
            onBlur={commit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    commit();
                }
            }}
            aria-label={t('Place on the route, 1 to :count', { count })}
            className="h-10 w-14 rounded-xl px-1 text-center text-base font-extrabold tabular-nums"
        />
    );
}
