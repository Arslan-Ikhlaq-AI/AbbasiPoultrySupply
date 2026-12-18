import { useState } from 'react';
import { Input } from '@/components/ui/input';
import {
    deliveryWeight,
    formatBaseQty,
    formatQty,
    fromDeliveryWeight,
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
 *
 * With `delivery` the quantity is for a customer, so the kg under a maund of
 * broiler is the delivered weight (38 kg) instead of the bought one (40 kg).
 *
 * With `weightName` broiler can also be typed in kg as it was weighed for the
 * customer (or when it came off the vehicle): press "kg". The number is then
 * submitted as `weightName` and the server turns it into maund at 38 kg.
 */
export function QuantityInput({
    type,
    name = 'quantity',
    unitName = 'unit',
    weightName,
    id,
    defaultValue,
    required = true,
    autoFocus = false,
    placeholder,
    onChange,
    className,
    delivery = false,
}: {
    type: PoultryType;
    name?: string;
    unitName?: string;
    /** Lets broiler be typed in kg on the scale; the kg are submitted under this name. */
    weightName?: string;
    id?: string;
    /** In the base unit (kg / pieces). */
    defaultValue?: number | null;
    required?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    /** Called with the quantity in kg / pieces (null when empty). */
    onChange?: (base: number | null) => void;
    className?: string;
    /** For a customer: show the weight they get. */
    delivery?: boolean;
}) {
    const tradeUnit = POULTRY[type].tradeUnit;
    const canWeigh = weightName !== undefined && tradeUnit === 'maund';
    const [weighed, setWeighed] = useState(false);
    const unit = weighed ? 'kg' : tradeUnit;
    const [value, setValue] = useState(
        defaultValue === null || defaultValue === undefined
            ? ''
            : String(toTrade(type, defaultValue)),
    );

    const inBase = (text: string, inKg = weighed): number | null => {
        const typed = Number(text);

        if (text === '' || !Number.isFinite(typed)) {
            return null;
        }

        return inKg ? fromDeliveryWeight(type, typed) : toBase(type, typed);
    };

    const base = inBase(value);

    // The same quantity, said in the other unit.
    const change = (toKg: boolean) => {
        if (toKg === weighed) {
            return;
        }

        const next =
            base === null
                ? ''
                : String(
                      toKg ? deliveryWeight(type, base) : toTrade(type, base),
                  );

        setWeighed(toKg);
        setValue(next);
        onChange?.(inBase(next, toKg));
    };

    return (
        <div className={cn('grid gap-1.5', className)}>
            <div className="flex items-center gap-2">
                <Input
                    id={id}
                    name={weighed ? weightName : name}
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
                {!weighed && (
                    <input type="hidden" name={unitName} value={unit} />
                )}
                {canWeigh ? (
                    <div
                        role="group"
                        className="flex h-12 shrink-0 overflow-hidden rounded-lg border bg-muted text-sm font-bold"
                    >
                        {(['maund', 'kg'] as const).map((choice) => (
                            <button
                                key={choice}
                                type="button"
                                aria-pressed={unit === choice}
                                onClick={() => change(choice === 'kg')}
                                className={cn(
                                    'min-w-14 px-3 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                                    unit === choice
                                        ? 'bg-primary text-primary-foreground'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {UNIT_LABEL[choice]}
                            </button>
                        ))}
                    </div>
                ) : (
                    <span className="flex h-12 min-w-16 shrink-0 items-center justify-center rounded-lg border bg-muted px-3 text-sm font-bold text-muted-foreground">
                        {UNIT_LABEL[unit]}
                    </span>
                )}
            </div>
            {tradeUnit === 'maund' && base !== null && base > 0 && (
                <p className="text-xs font-medium text-muted-foreground">
                    ={' '}
                    {weighed
                        ? formatQty(type, base)
                        : formatBaseQty(
                              type,
                              delivery ? deliveryWeight(type, base) : base,
                          )}
                </p>
            )}
        </div>
    );
}
