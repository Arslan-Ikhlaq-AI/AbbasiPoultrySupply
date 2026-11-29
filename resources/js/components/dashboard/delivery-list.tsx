import { MapPin, Truck } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Delivery, DeliveryStatus } from '@/types/dashboard';

const statusStyles: Record<DeliveryStatus, { fill: string; etaClass: string }> =
    {
        in_transit: {
            fill: 'var(--chart-1)',
            etaClass: 'text-foreground',
        },
        loading: {
            fill: 'var(--chart-5)',
            etaClass: 'text-muted-foreground',
        },
        delivered: {
            fill: 'var(--status-good)',
            etaClass: 'text-status-good-text',
        },
    };

export function DeliveryList({ deliveries }: { deliveries: Delivery[] }) {
    return (
        <ul className="flex flex-col divide-y">
            {deliveries.map((d) => {
                const style = statusStyles[d.status];

                return (
                    <li key={d.vehicle} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-center gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-brand-gold dark:bg-secondary">
                                <Truck className="size-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="truncate text-sm font-semibold">
                                        {d.driver}
                                    </p>
                                    <span
                                        className={cn(
                                            'shrink-0 text-xs font-bold tabular-nums',
                                            style.etaClass,
                                        )}
                                    >
                                        {d.eta}
                                    </span>
                                </div>
                                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                                    <span className="font-semibold">
                                        {d.vehicle}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <MapPin
                                        className="size-3 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span className="truncate">
                                        {d.destination}
                                    </span>
                                </p>
                            </div>
                        </div>
                        <div
                            role="progressbar"
                            aria-label={`${d.vehicle} to ${d.destination}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={d.progress}
                            className="mt-3 ml-13 h-1.5 overflow-hidden rounded-full"
                            style={{
                                backgroundColor: `color-mix(in oklab, ${style.fill} 16%, transparent)`,
                            }}
                        >
                            <div
                                className="h-full rounded-full"
                                style={{
                                    width: `${d.progress}%`,
                                    backgroundColor: style.fill,
                                }}
                            />
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
