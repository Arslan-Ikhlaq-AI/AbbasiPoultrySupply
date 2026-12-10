import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';

/**
 * "Working with us" tick box. Always submits `is_active` as 1 or 0, so
 * un-ticking really switches the driver / vehicle off.
 */
export function ActiveToggle({
    id,
    defaultChecked,
    label,
    hint,
}: {
    id: string;
    defaultChecked: boolean;
    label: string;
    hint: string;
}) {
    const [active, setActive] = useState(defaultChecked);

    return (
        <label
            htmlFor={id}
            className="flex cursor-pointer items-start gap-3 rounded-xl border bg-muted/40 p-3"
        >
            <input type="hidden" name="is_active" value={active ? '1' : '0'} />
            <Checkbox
                id={id}
                checked={active}
                onCheckedChange={(checked) => setActive(checked === true)}
                className="mt-0.5 size-5"
            />
            <span className="grid gap-0.5">
                <span className="text-sm font-semibold">{label}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
            </span>
        </label>
    );
}
