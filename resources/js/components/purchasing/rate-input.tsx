import { useState } from 'react';
import { moneyInputClass, RupeePrefix } from '@/components/app';
import { Input } from '@/components/ui/input';
import { formatRate } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    PER_UNIT_LABEL,
    POULTRY,
    toBaseRate,
    toTradeRate,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/**
 * A rate box (Rs) per unit the type is dealt in: broiler per maund (with what
 * it comes to per kg under it), breeder per kg, layer per piece.
 *
 * By default it submits two form fields: `name` (the number as typed) and
 * `unitName` (maund | kg | piece); the server converts to "per kg".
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
    min = 1,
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
    min?: number;
    required?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    /** Called with the rate per kg / per piece (null when empty). */
    onChange?: (base: number | null) => void;
    className?: string;
}) {
    const unit = POULTRY[type].tradeUnit;
    const [value, setValue] = useState(
        defaultValue === null || defaultValue === undefined
            ? ''
            : String(toTradeRate(type, defaultValue)),
    );

    const inBase = (text: string): number | null => {
        const typed = Number(text);

        return text !== '' && Number.isFinite(typed)
            ? toBaseRate(type, typed)
            : null;
    };

    const base = inBase(value);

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
                        min={min}
                        required={required}
                        autoFocus={autoFocus}
                        value={value}
                        onChange={(e) => {
                            setValue(e.target.value);
                            onChange?.(inBase(e.target.value));
                        }}
                        placeholder={
                            placeholder ??
                            { maund: '20800', kg: '410', piece: '350' }[unit]
                        }
                        className={cn(moneyInputClass, 'rounded-xl')}
                    />
                </div>
                {submitBase ? (
                    <input type="hidden" name={name} value={base ?? ''} />
                ) : (
                    <input type="hidden" name={unitName} value={unit} />
                )}
                <span className="flex h-12 shrink-0 items-center justify-center rounded-xl border bg-muted/70 px-3.5 text-sm font-semibold whitespace-nowrap text-muted-foreground">
                    {PER_UNIT_LABEL[unit]}
                </span>
            </div>
            {unit === 'maund' && base !== null && base > 0 && (
                <p className="w-fit rounded-md bg-muted/70 px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                    {t('= :base per kg', { base: formatRate(base) })}
                </p>
            )}
        </div>
    );
}
