import { useEffect, useRef, useState } from 'react';
import {
    formatCompact,
    formatRupees,
    formatRupeesCompact,
    parseLocalDate,
} from '@/lib/format';
import type { RevenuePoint } from '@/types/dashboard';

const MIN_HEIGHT = 280; // includes the x-axis label band
const MARGIN = { top: 28, right: 4, bottom: 30, left: 46 };
const BAR_MAX = 24;
const RADIUS = 4;
const X_LABEL_WIDTH = 46;

const shortDate = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
});
const longDate = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
});

function niceStep(raw: number): number {
    const base = 10 ** Math.floor(Math.log10(raw));
    const f = raw / base;
    const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;

    return nice * base;
}

function yTicks(max: number, target = 4): number[] {
    const step = niceStep(max / target);
    const top = Math.ceil(max / step) * step;
    const ticks: number[] = [];

    for (let v = 0; v <= top + step / 2; v += step) {
        ticks.push(v);
    }

    return ticks;
}

/** Column with a rounded data-end (top) and a square baseline. */
function columnPath(x: number, y: number, w: number, h: number): string {
    const r = Math.min(RADIUS, h, w / 2);
    const b = y + h;

    return `M${x},${b} V${y + r} A${r},${r} 0 0 1 ${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r} V${b} Z`;
}

function useSize<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });

    useEffect(() => {
        const el = ref.current;

        if (!el) {
            return;
        }

        const observer = new ResizeObserver(([entry]) =>
            setSize({
                width: entry.contentRect.width,
                height: entry.contentRect.height,
            }),
        );
        observer.observe(el);

        return () => observer.disconnect();
    }, []);

    return [ref, size] as const;
}

export function RevenueChart({ data }: { data: RevenuePoint[] }) {
    const [ref, { width, height }] = useSize<HTMLDivElement>();
    const [active, setActive] = useState<number | null>(null);
    const HEIGHT = Math.max(MIN_HEIGHT, height);

    const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
    const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
    const max = Math.max(...data.map((d) => d.amount));
    const ticks = yTicks(max);
    const top = ticks[ticks.length - 1];
    const band = data.length ? plotW / data.length : 0;
    const barW = Math.min(BAR_MAX, band * 0.6);
    const y = (v: number) => MARGIN.top + plotH - (v / top) * plotH;
    const peak = data.findIndex((d) => d.amount === max);
    const labelEvery = Math.max(1, Math.ceil(X_LABEL_WIDTH / (band || 1)));
    const last = data.length - 1;

    const tooltip =
        active !== null && width > 0
            ? {
                  point: data[active],
                  left: Math.min(
                      Math.max(MARGIN.left + band * active + band / 2, 70),
                      width - 70,
                  ),
                  top: y(data[active].amount) - 10,
              }
            : null;

    return (
        <div
            ref={ref}
            className="relative w-full flex-1"
            style={{ minHeight: MIN_HEIGHT }}
        >
            {width > 0 && (
                <svg
                    width={width}
                    height={HEIGHT}
                    role="group"
                    aria-label="Daily revenue for the last 14 days"
                    className="absolute inset-0 overflow-visible"
                    onPointerLeave={() => setActive(null)}
                >
                    {/* Gridlines + y-axis ticks */}
                    {ticks.map((t) => (
                        <g key={t}>
                            <line
                                x1={MARGIN.left}
                                x2={width - MARGIN.right}
                                y1={y(t)}
                                y2={y(t)}
                                stroke={
                                    t === 0 ? 'var(--input)' : 'var(--border)'
                                }
                                strokeWidth={1}
                                shapeRendering="crispEdges"
                            />
                            <text
                                x={MARGIN.left - 10}
                                y={y(t)}
                                dy="0.32em"
                                textAnchor="end"
                                className="fill-muted-foreground text-[11px] font-medium tabular-nums"
                            >
                                {formatCompact(t)}
                            </text>
                        </g>
                    ))}

                    {data.map((d, i) => {
                        const cx = MARGIN.left + band * i + band / 2;
                        const by = y(d.amount);
                        const isActive = active === i;
                        const dimmed = active !== null && !isActive;
                        const showLabel = (last - i) % labelEvery === 0;
                        const date = parseLocalDate(d.date);

                        return (
                            <g key={d.date}>
                                {isActive && (
                                    <rect
                                        x={MARGIN.left + band * i + 2}
                                        y={MARGIN.top - 8}
                                        width={Math.max(0, band - 4)}
                                        height={plotH + 8}
                                        rx={6}
                                        className="fill-muted"
                                    />
                                )}
                                <path
                                    d={columnPath(
                                        cx - barW / 2,
                                        by,
                                        barW,
                                        MARGIN.top + plotH - by,
                                    )}
                                    fill="var(--chart-1)"
                                    opacity={dimmed ? 0.45 : 1}
                                    className="transition-opacity duration-150"
                                />
                                {i === peak && !isActive && (
                                    <text
                                        x={Math.min(
                                            Math.max(cx, MARGIN.left + 28),
                                            width - 28,
                                        )}
                                        y={by - 8}
                                        textAnchor="middle"
                                        className="fill-foreground text-[11px] font-bold"
                                    >
                                        {formatRupeesCompact(d.amount)}
                                    </text>
                                )}
                                {showLabel && (
                                    <text
                                        x={cx}
                                        y={HEIGHT - 8}
                                        textAnchor="middle"
                                        className={
                                            i === last
                                                ? 'fill-foreground text-[11px] font-bold'
                                                : 'fill-muted-foreground text-[11px] font-medium'
                                        }
                                    >
                                        {i === last
                                            ? 'Today'
                                            : shortDate.format(date)}
                                    </text>
                                )}
                                {/* Hit target: the whole column band, not just the painted bar */}
                                <rect
                                    x={MARGIN.left + band * i}
                                    y={MARGIN.top}
                                    width={band}
                                    height={plotH}
                                    fill="transparent"
                                    tabIndex={0}
                                    role="img"
                                    aria-label={`${longDate.format(date)}: ${formatRupees(d.amount)}`}
                                    className="cursor-pointer outline-none"
                                    onPointerEnter={() => setActive(i)}
                                    onFocus={() => setActive(i)}
                                    onBlur={() => setActive(null)}
                                />
                            </g>
                        );
                    })}
                </svg>
            )}

            {tooltip && (
                <div
                    className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-3 py-2 text-popover-foreground shadow-lg"
                    style={{ left: tooltip.left, top: tooltip.top }}
                >
                    <div className="text-sm font-bold whitespace-nowrap">
                        {formatRupees(tooltip.point.amount)}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                        <span className="h-0.5 w-3 rounded-full bg-chart-1" />
                        {longDate.format(parseLocalDate(tooltip.point.date))}
                    </div>
                </div>
            )}
        </div>
    );
}

export function RevenueTable({ data }: { data: RevenuePoint[] }) {
    return (
        <div className="relative flex-1" style={{ minHeight: MIN_HEIGHT }}>
            <div className="absolute inset-0 overflow-y-auto">
                <table className="w-full text-sm">
                    <caption className="sr-only">
                        Daily revenue for the last 14 days
                    </caption>
                    <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                        <tr className="border-b">
                            <th className="py-2 text-left font-semibold">
                                Date
                            </th>
                            <th className="py-2 text-right font-semibold">
                                Revenue
                            </th>
                            <th className="py-2 text-right font-semibold">
                                vs previous day
                            </th>
                        </tr>
                    </thead>
                    <tbody className="tabular-nums">
                        {[...data].reverse().map((d, i, rows) => {
                            const prev = rows[i + 1];
                            const change = prev
                                ? ((d.amount - prev.amount) / prev.amount) * 100
                                : null;

                            return (
                                <tr
                                    key={d.date}
                                    className="border-b last:border-0"
                                >
                                    <td className="py-2">
                                        {longDate.format(
                                            parseLocalDate(d.date),
                                        )}
                                    </td>
                                    <td className="py-2 text-right font-semibold">
                                        {formatRupees(d.amount)}
                                    </td>
                                    <td className="py-2 text-right text-muted-foreground">
                                        {change === null
                                            ? '—'
                                            : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
