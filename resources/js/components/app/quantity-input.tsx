import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import { formatQty, KG_PER_MAUND, POULTRY, UNIT_LABEL } from '@/lib/poultry';
import type { PoultryType, Unit } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/**
 * A quantity box with its unit. For broiler the person can switch between
 * kg and maund (and sees what it comes to in kg); layer is kg; piece is pcs.
 *
 * Submits two form fields: `name` (the number as typed) and `unitName`
 * (kg | maund | piece). The server converts to kg / pieces.
 */
export function QuantityInput({
    type,
    name = 'quantity',
    unitName = 'unit',
    id,
    defaultValue,
    defaultUnit,
    required = true,
    autoFocus = false,
    placeholder,
    onChange,
    className,
}: {
    type: PoultryType;
    name?: string;
    unitName?: string;
    id?: string;
    /** In the base unit (kg / pieces). */
    defaultValue?: number | null;
    defaultUnit?: Unit;
    required?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    /** Called with the quantity in kg / pieces (null when empty). */
    onChange?: (base: number | null) => void;
    className?: string;
}) {
    const info = POULTRY[type];
    const [unit, setUnit] = useState<Unit>(
        defaultUnit && info.units.includes(defaultUnit)
            ? defaultUnit
            : info.unit,
    );
    const [value, setValue] = useState(
        defaultValue === null || defaultValue === undefined
            ? ''
            : String(defaultValue),
    );

    // The type can change while the form is open (type picker above the box).
    const activeUnit = info.units.includes(unit) ? unit : info.unit;
    const typed = Number(value);
    const base =
        value !== '' && Number.isFinite(typed)
            ? activeUnit === 'maund'
                ? typed * KG_PER_MAUND
                : typed
            : null;

    const update = (nextValue: string, nextUnit: Unit) => {
        setValue(nextValue);
        setUnit(nextUnit);

        const n = Number(nextValue);
        onChange?.(
            nextValue !== '' && Number.isFinite(n)
                ? nextUnit === 'maund'
                    ? n * KG_PER_MAUND
                    : n
                : null,
        );
    };

    return (
        <div className={cn('grid gap-1.5', className)}>
            <div className="flex items-center gap-2">
                <Input
                    id={id}
                    name={name}
                    type="number"
                    inputMode="decimal"
                    step={POULTRY[type].unit === 'piece' ? '1' : '0.01'}
                    min="0"
                    required={required}
                    autoFocus={autoFocus}
                    value={value}
                    onChange={(e) => update(e.target.value, activeUnit)}
                    placeholder={placeholder ?? '0'}
                    className="h-12 min-w-0 flex-1 [appearance:textfield] text-lg font-bold tabular-nums md:text-lg [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <input type="hidden" name={unitName} value={activeUnit} />
                {info.units.length > 1 ? (
                    <div
                        role="radiogroup"
                        aria-label={t('Unit')}
                        className="flex h-12 shrink-0 overflow-hidden rounded-lg border"
                    >
                        {info.units.map((u) => (
                            <button
                                key={u}
                                type="button"
                                role="radio"
                                aria-checked={u === activeUnit}
                                onClick={() => update(value, u)}
                                className={cn(
                                    'h-full min-w-14 px-3 text-sm font-bold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                    u === activeUnit
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-card text-muted-foreground hover:bg-muted',
                                )}
                            >
                                {UNIT_LABEL[u]}
                            </button>
                        ))}
                    </div>
                ) : (
                    <span className="flex h-12 min-w-16 shrink-0 items-center justify-center rounded-lg border bg-muted px-3 text-sm font-bold text-muted-foreground">
                        {UNIT_LABEL[info.unit]}
                    </span>
                )}
            </div>
            {activeUnit === 'maund' && base !== null && base > 0 && (
                <p className="text-xs font-medium text-muted-foreground">
                    = {formatQty(type, base)}
                </p>
            )}
        </div>
    );
}
