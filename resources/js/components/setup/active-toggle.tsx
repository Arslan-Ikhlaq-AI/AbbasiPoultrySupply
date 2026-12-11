import type { ReactNode } from 'react';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

/**
 * The "Active" tick box for a form. It always submits `is_active` (or
 * `name`) as 1 or 0, because the server treats a missing field as "yes".
 */
export function ActiveToggle({
    defaultChecked,
    label,
    hint,
    disabled = false,
    name = 'is_active',
}: {
    defaultChecked: boolean;
    label: string;
    hint?: ReactNode;
    disabled?: boolean;
    name?: string;
}) {
    const [on, setOn] = useState(defaultChecked);

    return (
        <label
            className={cn(
                'flex items-start gap-3 rounded-xl border bg-muted/40 p-3.5',
                disabled ? 'opacity-70' : 'cursor-pointer',
            )}
        >
            <input type="hidden" name={name} value={on ? '1' : '0'} />
            <Checkbox
                checked={on}
                disabled={disabled}
                onCheckedChange={(checked) => setOn(checked === true)}
                className="mt-0.5 size-5"
            />
            <span className="grid gap-0.5">
                <span className="text-sm font-semibold">{label}</span>
                {hint && (
                    <span className="text-xs text-muted-foreground">
                        {hint}
                    </span>
                )}
            </span>
        </label>
    );
}
