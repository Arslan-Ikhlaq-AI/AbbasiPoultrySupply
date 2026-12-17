import { Check, Flag, Lock, Warehouse, X } from 'lucide-react';
import type {
    KeyboardEvent,
    PointerEvent,
    ReactNode,
    Ref,
    RefObject,
} from 'react';
import {
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { isRtl, t } from '@/lib/i18n';
import {
    buildRoad,
    moveStop,
    nearestPlace,
    progressAt,
} from '@/lib/route-road';
import type { Road } from '@/lib/route-road';
import { cn } from '@/lib/utils';

/** One numbered stop on the road. */
export type RoadStop = {
    id: number;
    title: string;
    subtitle?: string | null;
    /** next = the driver's turn, locked = an earlier stop comes first. */
    state?: 'todo' | 'next' | 'locked' | 'done' | 'failed';
    /** Cannot be moved (already delivered). */
    fixed?: boolean;
    /** Shown instead of its place in the list. */
    number?: number;
    /** Stands out: the one being added or looked for. */
    highlight?: boolean;
};

/** Lets a "Play" button outside the road send the truck along it. */
export type RoadHandle = { play: () => void };

const FULL = { row: 136, top: 34, bottom: 92, cell: 124 };
const COMPACT = { row: 62, top: 24, bottom: 26, cell: 62 };

const reducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A route drawn as a winding road with numbered stops and a little truck.
 *
 * With `onReorder` the stops can be dragged to another place (the others make
 * room as you go); on touch screens they are held by their number so the page
 * still scrolls. With `truckAt` the truck stands there and drives on when it
 * changes.
 */
export function RouteRoad({
    stops,
    onReorder,
    selected = null,
    onSelect,
    truckAt,
    moving = false,
    compact = false,
    warehouse = true,
    finish = true,
    minCell,
    label,
    ref,
}: {
    stops: RoadStop[];
    onReorder?: (stops: RoadStop[]) => void;
    selected?: number | null;
    onSelect?: (id: number) => void;
    /** Place the truck is at: 0 = warehouse, 1 = first stop, 1.5 = on the way to the second. */
    truckAt?: number;
    /** The truck is driving right now. */
    moving?: boolean;
    /** Numbers only, for a small space. */
    compact?: boolean;
    warehouse?: boolean;
    finish?: boolean;
    minCell?: number;
    /** What the picture shows, for screen readers. */
    label: string;
    ref?: Ref<RoadHandle>;
}) {
    const box = useRef<HTMLDivElement>(null);
    const truck = useRef<HTMLDivElement>(null);
    const trail = useRef<SVGPathElement>(null);
    const playing = useRef({ frame: 0, timer: 0 });
    const [width, setWidth] = useState(0);
    /** While the truck drives the whole route: the last place it has passed. */
    const [passed, setPassed] = useState<number | null>(null);

    useLayoutEffect(() => {
        const element = box.current;

        if (!element) {
            return;
        }

        const measure = () => setWidth(element.clientWidth);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);

        return () => observer.disconnect();
    }, []);

    const size = compact ? COMPACT : FULL;
    const offset = warehouse ? 1 : 0;
    const places = stops.length + offset + (finish ? 1 : 0);
    const road = buildRoad({
        places,
        width,
        minCell: minCell ?? size.cell,
        rowHeight: size.row,
        top: size.top,
        rtl: isRtl,
    });
    const rest = progressAt(road, truckAt ?? 0.5);

    const { drag, handlers, dragged } = useStopDragging({
        box,
        road,
        stops,
        offset,
        onReorder,
    });

    const place = (part: number) => {
        truck.current?.style.setProperty('offset-distance', `${part * 100}%`);
        trail.current?.style.setProperty('stroke-dashoffset', `${1 - part}`);
    };

    const halt = () => {
        cancelAnimationFrame(playing.current.frame);
        clearTimeout(playing.current.timer);
    };

    useImperativeHandle(ref, () => ({
        play: () => {
            if (reducedMotion() || stops.length === 0) {
                return;
            }

            halt();
            const duration = Math.min(14000, 1400 + stops.length * 480);
            const start = performance.now();

            const tick = (now: number) => {
                const part = Math.min(1, (now - start) / duration);
                place(part);

                const reached =
                    road.progress.filter((p) => p <= part + 0.002).length - 1;
                setPassed(part < 1 ? reached : null);

                if (part < 1) {
                    playing.current.frame = requestAnimationFrame(tick);
                } else {
                    // Back to where it stood.
                    playing.current.timer = window.setTimeout(
                        () => place(rest),
                        700,
                    );
                }
            };

            playing.current.frame = requestAnimationFrame(tick);
        },
    }));

    useEffect(() => {
        const current = playing.current;

        return () => {
            cancelAnimationFrame(current.frame);
            clearTimeout(current.timer);
        };
    }, []);

    const driving = passed !== null;
    // Always the same order in the page, whatever the route: only the position
    // changes, so every stop glides to its new place.
    const nodes = stops
        .map((stop, index) => ({ stop, index }))
        .sort((a, b) => a.stop.id - b.stop.id);

    const focusStop = (index: number) =>
        box.current
            ?.querySelector<HTMLElement>(`[data-stop="${stops[index]?.id}"]`)
            ?.focus();

    const onKeyDown = (event: KeyboardEvent, index: number) => {
        const later = isRtl ? 'ArrowLeft' : 'ArrowRight';
        const earlier = isRtl ? 'ArrowRight' : 'ArrowLeft';
        const step =
            event.key === later || event.key === 'ArrowDown'
                ? 1
                : event.key === earlier || event.key === 'ArrowUp'
                  ? -1
                  : 0;

        if (step === 0) {
            return;
        }

        event.preventDefault();

        if (event.altKey) {
            onReorder?.(moveStop(stops, stops[index].id, index + step));
        } else {
            focusStop(index + step);
        }
    };

    const interactive = Boolean(onReorder ?? onSelect);
    const tabStop = stops.some((s) => s.id === selected)
        ? selected
        : stops[0]?.id;

    return (
        <div
            ref={box}
            role={interactive ? 'group' : 'img'}
            aria-label={label}
            className="relative w-full select-none"
            style={{ height: road.height + size.bottom }}
        >
            {width > 0 && (
                <>
                    <svg
                        width={width}
                        height={road.height + size.bottom}
                        className="pointer-events-none absolute top-0 left-0"
                        fill="none"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <path
                            d={road.path}
                            className="stroke-[#d5dbe8] dark:stroke-[#1d2846]"
                            strokeWidth={compact ? 17 : 30}
                            strokeLinecap="round"
                        />
                        <path
                            d={road.path}
                            pathLength={1}
                            className="road-draw stroke-[#3a4665] dark:stroke-[#34436d]"
                            strokeWidth={compact ? 12 : 22}
                            strokeLinecap="round"
                        />
                        <path
                            ref={trail}
                            d={road.path}
                            pathLength={1}
                            className={cn(
                                'stroke-brand-orange',
                                !driving &&
                                    'transition-[stroke-dashoffset] duration-1000 ease-in-out motion-reduce:transition-none',
                                truckAt === undefined &&
                                    !driving &&
                                    'opacity-0',
                            )}
                            strokeWidth={compact ? 12 : 22}
                            style={{
                                strokeDasharray: '1 1',
                                strokeDashoffset: 1 - rest,
                            }}
                        />
                        <path
                            d={road.path}
                            className={cn(
                                'stroke-white/85',
                                (moving || driving) && 'road-flow',
                            )}
                            strokeWidth={compact ? 1.5 : 2}
                            strokeDasharray={compact ? '6 6' : '10 10'}
                        />
                    </svg>

                    {warehouse && (
                        <Place at={road.points[0]} compact={compact}>
                            <span
                                className={cn(
                                    circle(compact),
                                    'border-brand-navy bg-brand-navy text-white dark:border-[#5b8def]',
                                )}
                            >
                                <Warehouse
                                    className={compact ? 'size-4' : 'size-5'}
                                />
                            </span>
                            {!compact && <Caption title={t('Warehouse')} />}
                        </Place>
                    )}

                    {nodes.map(({ stop, index }) => {
                        const held = drag?.id === stop.id;
                        const at = held ? drag : road.points[index + offset];

                        return (
                            <Place
                                key={stop.id}
                                at={at}
                                compact={compact}
                                held={held}
                            >
                                <Stop
                                    stop={stop}
                                    number={stop.number ?? index + 1}
                                    delay={Math.min(index * 45, 900)}
                                    compact={compact}
                                    held={held}
                                    selected={selected === stop.id}
                                    lit={
                                        driving &&
                                        passed !== null &&
                                        passed >= index + offset
                                    }
                                    draggable={
                                        Boolean(onReorder) && !stop.fixed
                                    }
                                    tabIndex={stop.id === tabStop ? 0 : -1}
                                    onClick={
                                        onSelect
                                            ? () =>
                                                  !dragged() &&
                                                  onSelect(stop.id)
                                            : undefined
                                    }
                                    onKeyDown={
                                        interactive
                                            ? (e) => onKeyDown(e, index)
                                            : undefined
                                    }
                                    {...(onReorder && !stop.fixed
                                        ? handlers(stop.id)
                                        : {})}
                                />
                            </Place>
                        );
                    })}

                    {finish && (
                        <Place at={road.points[places - 1]} compact={compact}>
                            <span
                                className={cn(
                                    circle(compact),
                                    'border-status-good bg-status-good text-white',
                                )}
                            >
                                <Flag
                                    className={compact ? 'size-4' : 'size-5'}
                                />
                            </span>
                            {!compact && <Caption title={t('Finish')} />}
                        </Place>
                    )}

                    {stops.length > 0 && (
                        <div
                            ref={truck}
                            aria-hidden="true"
                            className={cn(
                                'pointer-events-none absolute top-0 left-0 z-20',
                                !driving &&
                                    'transition-[offset-distance] duration-1000 ease-in-out motion-reduce:transition-none',
                                drag && 'opacity-0',
                            )}
                            style={{
                                offsetPath: `path("${road.path}")`,
                                offsetDistance: `${rest * 100}%`,
                                offsetRotate: 'auto',
                            }}
                        >
                            <Truck
                                small={compact}
                                className={cn(
                                    (moving || driving) && 'truck-drive',
                                )}
                            />
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

/** Puts its children on a point of the road; glides there when it changes. */
function Place({
    at,
    compact,
    held = false,
    children,
}: {
    at: { x: number; y: number };
    compact: boolean;
    held?: boolean;
    children: ReactNode;
}) {
    return (
        <div
            className={cn(
                'absolute top-0 left-0 flex flex-col items-center',
                compact
                    ? '-mt-[17px] -ml-[17px] w-[34px]'
                    : '-mt-6 -ml-[58px] w-[116px]',
                held
                    ? 'z-40'
                    : 'z-10 transition-transform duration-300 ease-out motion-reduce:transition-none',
            )}
            style={{ transform: `translate3d(${at.x}px, ${at.y}px, 0)` }}
        >
            {children}
        </div>
    );
}

const circle = (compact: boolean) =>
    cn(
        'flex shrink-0 items-center justify-center rounded-full border-[3px] font-extrabold tabular-nums shadow-md',
        compact ? 'size-[34px] text-sm' : 'size-12 text-lg',
    );

const STATE: Record<NonNullable<RoadStop['state']>, string> = {
    todo: 'border-brand-blue bg-card text-brand-blue dark:border-[#5b8def] dark:text-[#a9c4ff]',
    next: 'border-white bg-brand-orange text-white dark:border-[#0d1630]',
    locked: 'border-border bg-muted text-muted-foreground',
    done: 'border-status-good bg-status-good text-white',
    failed: 'border-status-critical bg-status-critical text-white',
};

function Stop({
    stop,
    number,
    delay,
    compact,
    held,
    selected,
    lit,
    draggable,
    onClick,
    ...events
}: {
    stop: RoadStop;
    number: number;
    delay: number;
    compact: boolean;
    held: boolean;
    selected: boolean;
    lit: boolean;
    draggable: boolean;
    tabIndex: number;
    onClick?: () => void;
    onKeyDown?: (event: KeyboardEvent) => void;
    onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove?: (event: PointerEvent<HTMLElement>) => void;
    onPointerUp?: (event: PointerEvent<HTMLElement>) => void;
    onPointerCancel?: (event: PointerEvent<HTMLElement>) => void;
}) {
    const state = stop.state ?? 'todo';
    const Icon = state === 'done' ? Check : state === 'failed' ? X : null;
    const content = (
        <>
            <span
                data-handle
                className={cn(
                    'relative',
                    circle(compact),
                    stop.highlight && state === 'todo'
                        ? STATE.next
                        : STATE[state],
                    'transition-[background-color,border-color,color,scale,box-shadow] duration-200',
                    lit &&
                        (stop.fixed
                            ? 'scale-110'
                            : 'scale-110 border-white bg-brand-orange text-white'),
                    draggable &&
                        'touch-none group-hover:scale-110 group-hover:shadow-lg',
                    held && 'scale-125 shadow-2xl',
                    selected &&
                        'ring-4 ring-brand-orange/40 group-focus-visible:ring-brand-orange/60',
                )}
            >
                {(state === 'next' || stop.highlight) && (
                    <span className="stop-ping absolute inset-0 -z-10 rounded-full bg-brand-orange/60" />
                )}
                {Icon ? (
                    <Icon
                        className={compact ? 'size-4' : 'size-6'}
                        strokeWidth={3}
                    />
                ) : (
                    number
                )}
                {state === 'locked' && !compact && (
                    <Lock className="absolute -end-1 -bottom-1 size-5 rounded-full bg-card p-0.5" />
                )}
            </span>
            {!compact && (
                <Caption
                    title={stop.title}
                    subtitle={stop.subtitle}
                    strong={held || selected || stop.highlight}
                />
            )}
        </>
    );
    const name = t('Stop :number: :name', { number, name: stop.title });
    const base = 'stop-pop group flex w-full flex-col items-center';

    if (!onClick && !draggable) {
        return (
            <span
                className={base}
                style={{ animationDelay: `${delay}ms` }}
                title={compact ? name : undefined}
            >
                {content}
            </span>
        );
    }

    return (
        <button
            type="button"
            data-stop={stop.id}
            aria-label={name}
            aria-pressed={selected}
            aria-keyshortcuts={
                draggable ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined
            }
            onClick={onClick}
            {...events}
            className={cn(
                base,
                'rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60',
                draggable && (held ? 'cursor-grabbing' : 'cursor-grab'),
            )}
            style={{ animationDelay: `${delay}ms` }}
        >
            {content}
        </button>
    );
}

function Caption({
    title,
    subtitle,
    strong = false,
}: {
    title: string;
    subtitle?: string | null;
    strong?: boolean;
}) {
    return (
        <span
            className={cn(
                'mt-1.5 flex max-w-full flex-col items-center rounded-lg px-1.5 py-0.5 text-center',
                strong && 'bg-card shadow-md',
            )}
        >
            <span
                dir="auto"
                className="line-clamp-2 text-xs leading-tight font-bold break-words"
            >
                {title}
            </span>
            {subtitle && (
                <span
                    dir="auto"
                    className="mt-0.5 max-w-full truncate text-[11px] leading-tight font-medium text-muted-foreground"
                >
                    {subtitle}
                </span>
            )}
        </span>
    );
}

/** Seen from above, so it looks right whichever way the road turns. */
function Truck({ small, className }: { small: boolean; className?: string }) {
    return (
        <svg
            viewBox="0 0 50 24"
            width={small ? 24 : 46}
            className={cn('drop-shadow-md', className)}
        >
            <rect x="1" y="2" width="32" height="20" rx="3" fill="#ffffff" />
            <rect x="3" y="4" width="28" height="16" rx="2" fill="#f5b014" />
            <path
                d="M10 4v16M17 4v16M24 4v16"
                stroke="#ffffff"
                strokeOpacity="0.75"
                strokeWidth="1.5"
            />
            <rect x="34" y="3" width="14" height="18" rx="4.5" fill="#e8231a" />
            <path d="M41 5.5c2.6 1.6 2.6 11.4 0 13z" fill="#dff0ff" />
            <circle cx="47" cy="6" r="1.4" fill="#fff3b0" />
            <circle cx="47" cy="18" r="1.4" fill="#fff3b0" />
        </svg>
    );
}

type Session = {
    id: number;
    /** Where in the stop it was picked up. */
    grabX: number;
    grabY: number;
    startX: number;
    startY: number;
    clientX: number;
    clientY: number;
    moved: boolean;
    /** To go back to with Escape. */
    before: RoadStop[];
    frame: number;
};

/** Pick a stop up, carry it along the road, and let the others make room. */
function useStopDragging({
    box,
    road,
    stops,
    offset,
    onReorder,
}: {
    box: RefObject<HTMLDivElement | null>;
    road: Road;
    stops: RoadStop[];
    offset: number;
    onReorder?: (stops: RoadStop[]) => void;
}) {
    const [drag, setDrag] = useState<{
        id: number;
        x: number;
        y: number;
    } | null>(null);
    const session = useRef<Session | null>(null);
    const justDragged = useRef(false);
    const latest = useRef({ road, stops, offset, onReorder });

    useLayoutEffect(() => {
        latest.current = { road, stops, offset, onReorder };
    });

    const follow = () => {
        const s = session.current;
        const element = box.current;

        if (!s?.moved || !element) {
            return;
        }

        const now = latest.current;
        const rect = element.getBoundingClientRect();
        const at = {
            x: s.clientX - rect.left - s.grabX,
            y: s.clientY - rect.top - s.grabY,
        };
        setDrag({ id: s.id, ...at });

        const free = now.stops.flatMap((stop, i) => (stop.fixed ? [] : [i]));
        const place =
            nearestPlace(
                now.road.points,
                at,
                free.map((i) => i + now.offset),
            ) - now.offset;
        const next = moveStop(now.stops, s.id, place);

        if (next !== now.stops) {
            now.onReorder?.(next);
        }
    };

    /** Scroll along when the stop is held near the top or bottom edge. */
    const autoScroll = () => {
        const s = session.current;

        if (!s) {
            return;
        }

        const scroller = scrollParent(box.current);
        const area = scroller?.getBoundingClientRect();
        const top = (area?.top ?? 0) + 70;
        const bottom = (area?.bottom ?? window.innerHeight) - 70;
        const speed =
            s.clientY < top
                ? (s.clientY - top) / 6
                : s.clientY > bottom
                  ? (s.clientY - bottom) / 6
                  : 0;

        if (s.moved && speed !== 0) {
            (scroller ?? window).scrollBy(0, speed);
            follow();
        }

        s.frame = requestAnimationFrame(autoScroll);
    };

    const end = () => {
        if (session.current) {
            cancelAnimationFrame(session.current.frame);
            justDragged.current = session.current.moved;
        }

        session.current = null;
        setDrag(null);
    };

    const active = drag !== null;

    useEffect(() => {
        if (!active) {
            return;
        }

        const onKey = (event: globalThis.KeyboardEvent) => {
            if (event.key === 'Escape' && session.current) {
                event.preventDefault();
                event.stopPropagation();
                latest.current.onReorder?.(session.current.before);
                cancelAnimationFrame(session.current.frame);
                justDragged.current = true;
                session.current = null;
                setDrag(null);
            }
        };

        // Before anything else (a dialog would close).
        window.addEventListener('keydown', onKey, true);

        return () => window.removeEventListener('keydown', onKey, true);
    }, [active]);

    useEffect(
        () => () => cancelAnimationFrame(session.current?.frame ?? 0),
        [],
    );

    const handlers = (id: number) => ({
        onPointerDown: (event: PointerEvent<HTMLElement>) => {
            justDragged.current = false;

            const onHandle = (event.target as HTMLElement).closest(
                '[data-handle]',
            );

            // A finger anywhere but on the number scrolls the page.
            if (
                event.button !== 0 ||
                (event.pointerType !== 'mouse' && !onHandle)
            ) {
                return;
            }

            const rect = box.current?.getBoundingClientRect();
            const now = latest.current;
            const at =
                now.road.points[
                    now.stops.findIndex((s) => s.id === id) + now.offset
                ];

            if (!rect || !at) {
                return;
            }

            event.currentTarget.setPointerCapture(event.pointerId);
            session.current = {
                id,
                grabX: event.clientX - rect.left - at.x,
                grabY: event.clientY - rect.top - at.y,
                startX: event.clientX,
                startY: event.clientY,
                clientX: event.clientX,
                clientY: event.clientY,
                moved: false,
                before: now.stops,
                frame: requestAnimationFrame(autoScroll),
            };
        },
        onPointerMove: (event: PointerEvent<HTMLElement>) => {
            const s = session.current;

            if (!s) {
                return;
            }

            s.clientX = event.clientX;
            s.clientY = event.clientY;
            s.moved ||=
                Math.hypot(s.clientX - s.startX, s.clientY - s.startY) > 5;
            follow();
        },
        onPointerUp: end,
        onPointerCancel: end,
    });

    return {
        drag,
        handlers,
        /** True for the click that follows letting go of a stop. */
        dragged: () => justDragged.current,
    };
}

function scrollParent(element: HTMLElement | null): HTMLElement | null {
    for (let el = element?.parentElement; el; el = el.parentElement) {
        if (
            el !== document.body &&
            el !== document.documentElement &&
            el.scrollHeight > el.clientHeight &&
            /(auto|scroll)/.test(getComputedStyle(el).overflowY)
        ) {
            return el;
        }
    }

    return null;
}
