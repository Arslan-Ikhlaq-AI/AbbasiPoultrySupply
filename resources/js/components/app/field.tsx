import type { ReactNode } from 'react';
import InputError from '@/components/input-error';
import { Label } from '@/components/ui/label';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** A form field: label on top, the control, then a hint or an error. */
export function Field({
    label,
    htmlFor,
    error,
    hint,
    optional = false,
    className,
    children,
}: {
    label: string;
    htmlFor?: string;
    error?: string;
    hint?: ReactNode;
    optional?: boolean;
    className?: string;
    children: ReactNode;
}) {
    return (
        <div className={cn('grid content-start gap-2', className)}>
            <Label htmlFor={htmlFor} className="text-sm font-semibold">
                {label}
                {optional && (
                    <span className="font-normal text-muted-foreground">
                        {' '}
                        {t('(optional)')}
                    </span>
                )}
            </Label>
            {children}
            {hint && !error && (
                <p className="text-xs text-muted-foreground">{hint}</p>
            )}
            <InputError message={error} />
        </div>
    );
}

/** A number box with "Rs" in front, for money and rates. */
export const moneyInputClass =
    'h-12 [appearance:textfield] ps-11 text-lg font-bold tabular-nums md:text-lg [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

export function RupeePrefix() {
    return (
        <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
            Rs
        </span>
    );
}
