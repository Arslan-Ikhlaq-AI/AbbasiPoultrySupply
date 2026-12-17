/*
| The winding road a delivery route is drawn on: where every stop sits, the
| line through them, and moving a stop to another place. No map involved.
|
| The road starts at the warehouse, runs along the row, turns at the edge and
| comes back on the next row:
|
|   [warehouse] -- 1 -- 2 -- 3 --.
|       .-- 7 ---- 6 -- 5 -- 4 --'
|       '-- 8 -- [finish]
*/

export type Point = { x: number; y: number };

export type Road = {
    /** One point per place, in driving order (warehouse and finish included). */
    points: Point[];
    /** SVG path through all the points. */
    path: string;
    /** How far along the road each point is, 0 to 1. */
    progress: number[];
    height: number;
};

/** Room at each side for the road to turn in. */
const GUTTER = 26;
/** How round the turns are. */
const RADIUS = 24;
/** Few stops on a wide screen: keep them this close together. */
const MAX_CELL = 230;

export function buildRoad({
    places,
    width,
    minCell,
    rowHeight,
    top,
    rtl = false,
}: {
    places: number;
    width: number;
    /** Narrowest a stop may get before the road takes another row. */
    minCell: number;
    rowHeight: number;
    /** Distance from the top edge to the middle of the first row. */
    top: number;
    rtl?: boolean;
}): Road {
    const inner = Math.max(width - GUTTER * 2, minCell);
    const columns = Math.max(
        1,
        Math.min(places, Math.max(2, Math.floor(inner / minCell))),
    );
    const cell = Math.min(inner / columns, MAX_CELL);
    const left = (width - cell * columns) / 2;
    const rows = Math.ceil(places / columns);
    const mirror = (x: number) => (rtl ? width - x : x);

    const points: Point[] = [];
    const lengths: number[] = [];
    let path = '';
    let length = 0;

    for (let i = 0; i < places; i++) {
        const row = Math.floor(i / columns);
        const forward = row % 2 === 0;
        const step = i % columns;
        const column = forward ? step : columns - 1 - step;
        const x = left + (column + 0.5) * cell;
        const y = top + row * rowHeight;

        if (i === 0) {
            path = `M ${mirror(x)} ${y}`;
        } else if (step > 0) {
            path += ` L ${mirror(x)} ${y}`;
            length += cell;
        } else {
            // Round the corner from the end of the row above.
            const way = forward ? -1 : 1;
            const edge = x + way * (cell / 2 + 6);
            const before = edge - way * RADIUS;
            const above = y - rowHeight;
            const rightwards = way === 1;
            const sweep = rightwards === rtl ? 0 : 1;

            path +=
                ` L ${mirror(before)} ${above}` +
                ` A ${RADIUS} ${RADIUS} 0 0 ${sweep} ${mirror(edge)} ${above + RADIUS}` +
                ` L ${mirror(edge)} ${y - RADIUS}` +
                ` A ${RADIUS} ${RADIUS} 0 0 ${sweep} ${mirror(before)} ${y}` +
                ` L ${mirror(x)} ${y}`;
            length +=
                2 * Math.abs(before - x) +
                Math.PI * RADIUS +
                (rowHeight - 2 * RADIUS);
        }

        points.push({ x: mirror(x), y });
        lengths.push(length);
    }

    return {
        points,
        path,
        progress: lengths.map((l) => (length > 0 ? l / length : 0)),
        height: top + (rows - 1) * rowHeight,
    };
}

/** How far along the road a place is; 2.5 is half-way between places 2 and 3. */
export function progressAt(road: Road, place: number): number {
    const last = road.progress.length - 1;
    const at = Math.max(0, Math.min(place, last));
    const from = Math.floor(at);
    const to = Math.min(from + 1, last);

    return (
        road.progress[from] +
        (road.progress[to] - road.progress[from]) * (at - from)
    );
}

/** The place nearest to a point, out of the ones allowed. */
export function nearestPlace(
    points: Point[],
    at: Point,
    allowed: number[],
): number {
    return allowed.reduce((best, place) => {
        const distance = (p: number) =>
            (points[p].x - at.x) ** 2 + (points[p].y - at.y) ** 2;

        return distance(place) < distance(best) ? place : best;
    }, allowed[0]);
}

/**
 * Move a stop to another place (0 = first). The stops in between shift up or
 * down; fixed stops (already delivered) stay exactly where they are.
 */
export function moveStop<T extends { id: number; fixed?: boolean }>(
    stops: T[],
    id: number,
    to: number,
): T[] {
    const movable = stops.filter((s) => !s.fixed);
    const from = movable.findIndex((s) => s.id === id);

    if (from < 0) {
        return stops;
    }

    // "to" counts every stop; find the same spot among those that can move.
    const before = stops.slice(0, Math.max(0, to)).filter((s) => !s.fixed);
    const target = Math.min(before.length, movable.length - 1);

    if (target === from) {
        return stops;
    }

    const [moved] = movable.splice(from, 1);
    movable.splice(target, 0, moved);

    return stops.map((s) => (s.fixed ? s : (movable.shift() as T)));
}

/** True when both lists visit the same stops in the same order. */
export const sameOrder = (a: { id: number }[], b: { id: number }[]) =>
    a.length === b.length && a.every((stop, i) => stop.id === b[i].id);
