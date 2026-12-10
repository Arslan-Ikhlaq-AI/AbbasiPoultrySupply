import { router } from '@inertiajs/react';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { RouteFormDefinition } from '@/wayfinder';

type FormDataValue = string | number | boolean | null | FormDataValue[];

/**
 * A button that does one thing on the server straight away ("Confirm",
 * "Send to driver"). Give it a wayfinder form action and optional data.
 * For anything that needs a "are you sure?", use FormDialog instead.
 */
export function PostButton({
    action,
    data,
    children,
    disabled,
    onDone,
    ...props
}: Omit<ComponentProps<typeof Button>, 'onClick' | 'type'> & {
    action: RouteFormDefinition<'post'>;
    data?: Record<string, FormDataValue>;
    onDone?: () => void;
}) {
    const [busy, setBusy] = useState(false);

    return (
        <Button
            type="button"
            disabled={disabled || busy}
            onClick={() =>
                router.post(action.action, data ?? {}, {
                    preserveScroll: true,
                    onStart: () => setBusy(true),
                    onFinish: () => setBusy(false),
                    onSuccess: () => onDone?.(),
                })
            }
            {...props}
        >
            {busy && <Spinner />}
            {children}
        </Button>
    );
}
