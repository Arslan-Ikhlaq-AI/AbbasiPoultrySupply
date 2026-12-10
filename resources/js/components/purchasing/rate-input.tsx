import { useState } from 'react';
import { moneyInputClass, RupeePrefix } from '@/components/app';
import { Input } from '@/components/ui/input';
import { formatRate } from '@/lib/format';
import { t } from '@/lib/i18n';
import { KG_PER_MAUND, POULTRY } from '@/lib/poultry';
import type { PoultryType, Unit } from '@/lib/poultry';
import { cn } from '@/lib/utils';

const PER_LABEL: Record<Unit, string> = {
    kg: t('per kg'),
    maund: t('per maund'),
    piece: t('per pc'),
};

/** A rate per kg / per piece shown in `unit` (per maund is 40 times more). */
function fromBase(rate: number, unit: Unit): number {
    return unit === 'maund'
        ? Math.round(rate * KG_PER_MAUND * 100) / 100
        : rate;
}

/**
 * A rate box (Rs). Broiler starts per maund (40 kg), the way vendors quote it,
 * and can be switched to per kg; it shows what it comes to the other way.
 * Breeder is per kg and layer is per piece.
 *
 * By default it submits two form fields: `name` (the number as typed) and
 * `unitName` (kg | maund | piece); the server converts to "per kg".
 * With `submitBase` it submits only `name`, already converted to per kg /
 * per piece (for forms whose request has no rate unit).
 */
export function RateInput({
    type,
    name = 'rate',
    unitName = 'rate_unit',
    submitBase = false,
    id,
    defaultValue,
    required = true,
    autoFocus = false,
    placeholder,
    onChange,
    className,
}: {
    type: PoultryType;
    name?: string;
    unitName?: string;
    submitBase?: boolean;
    id?: string;
    /** Per kg / per piece. */
    defaultValue?: number | null;
    required?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    /** Called with the rate per kg / per piece (null when empty). */
    onChange?: (base: number | null) => void;
    className?: string;
}) {
    const info = POULTRY[type];
    // null = the type's usual rate unit, until the person picks another one.
    const [unit, setUnit] = useState<Unit | null>(null);
    const [value, setValue] = useState(
        defaultValue === null || defaultValue === undefined
            ? ''
            : String(fromBase(defaultValue, info.rateUnit)),
    );

    // The type can change while the form is open (type picker above the box).
    const activeUnit = unit && info.units.includes(unit) ? unit : info.rateUnit;

    const toBaseRate = (text: string, per: Unit): number | null => {
        const n = Number(text);

        if (text === '' || !Number.isFinite(n)) {
            return null;
        }

        return per === 'maund' ? Math.round((n / KG_PER_MAUND) * 100) / 100 : n;
    };

    const base = toBaseRate(value, activeUnit);

    const update = (nextValue: string, nextUnit: Unit) => {
        setValue(nextValue);
        setUnit(nextUnit);
        onChange?.(toBaseRate(nextValue, nextUnit));
    };

    return (
        <div className={cn('grid gap-1.5', className)}>
            <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <RupeePrefix />
                    <Input
                        id={id}
                        name={submitBase ? undefined : name}
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="1"
                        required={required}
                        autoFocus={autoFocus}
                        value={value}
                        onChange={(e) => update(e.target.value, activeUnit)}
                        placeholder={
                            placeholder ??
                            { maund: '20800', kg: '410', piece: '350' }[
                                activeUnit
                            ]
                        }
                        className={cn(moneyInputClass, 'rounded-xl')}
                    />
                </div>
                {submitBase ? (
                    <input type="hidden" name={name} value={base ?? ''} />
                ) : (
                    <input type="hidden" name={unitName} value={activeUnit} />
                )}
                {info.units.length > 1 ? (
                    <div
                        role="radiogroup"
                        aria-label={t('Rate is per')}
                        className="flex h-12 shrink-0 items-center gap-1 rounded-xl border bg-muted/70 p-1"
                    >
                        {info.units.map((u) => (
                            <button
                                key={u}
                                type="button"
                                role="radio"
                                aria-checked={u === activeUnit}
                                onClick={() => update(value, u)}
                                className={cn(
                                    'h-full rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                    u === activeUnit
                                        ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {PER_LABEL[u]}
                            </button>
                        ))}
                    </div>
                ) : (
                    <span className="flex h-12 shrink-0 items-center justify-center rounded-xl border bg-muted/70 px-3.5 text-sm font-semibold whitespace-nowrap text-muted-foreground">
                        {PER_LABEL[info.unit]}
                    </span>
                )}
            </div>
            {type === 'broiler' && base !== null && base > 0 && (
                <p className="w-fit rounded-md bg-muted/70 px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                    {activeUnit === 'maund'
                        ? t('= :base per kg', { base: formatRate(base) })
                        : t('= :base per maund (40 kg)', {
                              base: formatRate(base * KG_PER_MAUND),
                          })}
                </p>
            )}
        </div>
    );
}
