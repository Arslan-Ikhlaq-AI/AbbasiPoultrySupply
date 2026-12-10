import { t } from '@/lib/i18n';
import { POULTRY, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/** Coloured chip with the poultry type's icon and name. */
export function TypeBadge({
    type,
    className,
    iconOnly = false,
}: {
    type: PoultryType;
    className?: string;
    iconOnly?: boolean;
}) {
    const info = POULTRY[type];
    const Icon = info.icon;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap',
                info.chip,
                className,
            )}
            title={info.label}
        >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            {iconOnly ? (
                <span className="sr-only">{info.label}</span>
            ) : (
                info.label
            )}
        </span>
    );
}

/**
 * Three big buttons to choose Broiler / Breeder / Layer.
 * Give it a `name` to also submit the choice with a form.
 */
export function TypePicker({
    value,
    onChange,
    name,
    types = POULTRY_TYPES.map((t) => t.value),
    counts,
    className,
}: {
    value: PoultryType;
    onChange: (type: PoultryType) => void;
    name?: string;
    types?: PoultryType[];
    /** Optional small number shown on each button (e.g. rates received). */
    counts?: Partial<Record<PoultryType, number>>;
    className?: string;
}) {
    return (
        <div
            role="radiogroup"
            aria-label={t('Poultry type')}
            className={cn('grid gap-2', className)}
            style={{
                gridTemplateColumns: `repeat(${types.length}, minmax(0, 1fr))`,
            }}
        >
            {name && <input type="hidden" name={name} value={value} />}
            {types.map((type) => {
                const info = POULTRY[type];
                const Icon = info.icon;
                const selected = type === value;

                return (
                    <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChange(type)}
                        className={cn(
                            'flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:text-base',
                            selected
                                ? info.solid
                                : 'border-border bg-card text-foreground hover:bg-muted',
                        )}
                    >
                        <Icon className="size-5 shrink-0" aria-hidden="true" />
                        {info.label}
                        {counts?.[type] !== undefined && (
                            <span
                                className={cn(
                                    'rounded-full px-1.5 text-xs tabular-nums',
                                    selected
                                        ? 'bg-white/25'
                                        : 'bg-muted text-muted-foreground',
                                )}
                            >
                                {counts[type]}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
