import { useState } from 'react';
import { Input } from '@/components/ui/input';
import {
    formatBaseQty,
    POULTRY,
    toBase,
    toTrade,
    UNIT_LABEL,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/**
 * A quantity box with the unit the type is dealt in: broiler in maund (with
 * what it comes to in kg under it), breeder in kg, layer in pieces.
 *
 * Submits two form fields: `name` (the number as typed) and `unitName`
 * (maund | kg | piece). The server converts to kg / pieces.
 */
export function QuantityInput({
    type,
    name = 'quantity',
    unitName = 'unit',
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
    id?: string;
    /** In the base unit (kg / pieces). */
    defaultValue?: number | null;
    required?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    /** Called with the quantity in kg / pieces (null when empty). */
    onChange?: (base: number | null) => void;
    className?: string;
}) {
    const unit = POULTRY[type].tradeUnit;
    const [value, setValue] = useState(
        defaultValue === null || defaultValue === undefined
            ? ''
            : String(toTrade(type, defaultValue)),
    );

    const inBase = (text: string): number | null => {
        const typed = Number(text);

        return text !== '' && Number.isFinite(typed)
            ? toBase(type, typed)
            : null;
    };

    const base = inBase(value);

    return (
        <div className={cn('grid gap-1.5', className)}>
            <div className="flex items-center gap-2">
                <Input
                    id={id}
                    name={name}
                    type="number"
                    inputMode="decimal"
                    step={{ maund: 'any', kg: '0.01', piece: '1' }[unit]}
                    min="0"
                    required={required}
                    autoFocus={autoFocus}
                    value={value}
                    onChange={(e) => {
                        setValue(e.target.value);
                        onChange?.(inBase(e.target.value));
                    }}
                    placeholder={placeholder ?? '0'}
                    className="h-12 min-w-0 flex-1 [appearance:textfield] text-lg font-bold tabular-nums md:text-lg [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <input type="hidden" name={unitName} value={unit} />
                <span className="flex h-12 min-w-16 shrink-0 items-center justify-center rounded-lg border bg-muted px-3 text-sm font-bold text-muted-foreground">
                    {UNIT_LABEL[unit]}
                </span>
            </div>
            {unit === 'maund' && base !== null && base > 0 && (
                <p className="text-xs font-medium text-muted-foreground">
                    = {formatBaseQty(type, base)}
                </p>
            )}
        </div>
    );
}
