import { AlertOctagon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StockItem } from '@/types/dashboard';

type Level = 'ok' | 'low' | 'critical';

const LOW_AT = 0.4;
const CRITICAL_AT = 0.25;

const levels: Record<
    Level,
    { label: string; icon: typeof CheckCircle2; fill: string; text: string }
> = {
    ok: {
        label: 'In stock',
        icon: CheckCircle2,
        fill: 'var(--chart-1)',
        text: 'text-status-good-text',
    },
    low: {
        label: 'Low',
        icon: AlertTriangle,
        fill: 'var(--status-warning)',
        text: 'text-status-warning-text',
    },
    critical: {
        label: 'Reorder',
        icon: AlertOctagon,
        fill: 'var(--status-critical)',
        text: 'text-status-critical-text',
    },
};

function levelFor(ratio: number): Level {
    if (ratio < CRITICAL_AT) {
        return 'critical';
    }

    return ratio < LOW_AT ? 'low' : 'ok';
}

export function StockLevels({ items }: { items: StockItem[] }) {
    const sorted = [...items].sort(
        (a, b) => a.quantity / a.capacity - b.quantity / b.capacity,
    );

    return (
        <ul className="flex flex-col gap-5">
            {sorted.map((item) => {
                const ratio = Math.min(1, item.quantity / item.capacity);
                const level = levels[levelFor(ratio)];
                const Icon = level.icon;

                return (
                    <li key={item.name}>
                        <div className="mb-2 flex items-center justify-between gap-3">
                            <span className="truncate text-sm font-semibold">
                                {item.name}
                            </span>
                            <span
                                className={cn(
                                    'inline-flex shrink-0 items-center gap-1 text-xs font-bold',
                                    level.text,
                                )}
                            >
                                <Icon className="size-3.5" aria-hidden="true" />
                                {level.label}
                            </span>
                        </div>
                        <div
                            role="meter"
                            aria-label={`${item.name} stock`}
                            aria-valuemin={0}
                            aria-valuemax={item.capacity}
                            aria-valuenow={item.quantity}
                            aria-valuetext={`${formatNumber(item.quantity)} of ${formatNumber(item.capacity)} ${item.unit} (${level.label})`}
                            className="h-2 w-full overflow-hidden rounded-full"
                            style={{
                                backgroundColor: `color-mix(in oklab, ${level.fill} 16%, transparent)`,
                            }}
                        >
                            <div
                                className="h-full rounded-full"
                                style={{
                                    width: `${ratio * 100}%`,
                                    backgroundColor: level.fill,
                                }}
                            />
                        </div>
                        <div className="mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
                            <span>
                                {formatNumber(item.quantity)} /{' '}
                                {formatNumber(item.capacity)} {item.unit}
                            </span>
                            <span>{Math.round(ratio * 100)}%</span>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
