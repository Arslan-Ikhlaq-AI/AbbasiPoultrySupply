import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A compact pill-shaped toggle between a few options. */
export function Segmented<T extends string>({
    label,
    value,
    onChange,
    options,
    className,
}: {
    label: string;
    value: T;
    onChange: (value: T) => void;
    options: {
        value: T;
        label: string;
        icon?: LucideIcon;
        dot?: string;
        count?: number;
    }[];
    className?: string;
}) {
    return (
        <div
            role="radiogroup"
            aria-label={label}
            className={cn(
                'flex h-10 items-center gap-0.5 rounded-xl bg-muted p-1',
                className,
            )}
        >
            {options.map((o) => {
                const selected = o.value === value;
                const Icon = o.icon;

                return (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChange(o.value)}
                        className={cn(
                            'flex h-full items-center gap-1.5 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                            selected
                                ? 'bg-card text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {Icon && <Icon className="size-4" aria-hidden="true" />}
                        {o.dot && (
                            <span
                                className={cn('size-2 rounded-full', o.dot)}
                                aria-hidden="true"
                            />
                        )}
                        {o.label}
                        {o.count !== undefined && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {o.count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
