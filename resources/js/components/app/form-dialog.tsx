import { Form } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { RouteFormDefinition } from '@/wayfinder';

type Errors = Record<string, string>;

/**
 * A pop-up form. Give it a wayfinder form action (`Controller.store.form()`)
 * and the fields; it handles submitting, the spinner, validation errors and
 * closing itself when the save worked.
 *
 * Fields are plain inputs with a `name`; nested names like
 * `items[0][quantity]` are sent as arrays.
 */
export function FormDialog({
    open,
    onOpenChange,
    title,
    description,
    action,
    submitLabel = t('Save'),
    destructive = false,
    formKey,
    wide = false,
    canSubmit = true,
    onSaved,
    children,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: ReactNode;
    /** null renders nothing inside (e.g. while no row is selected). */
    action: RouteFormDefinition<'post'> | null;
    submitLabel?: string;
    /** Red confirm button for deleting / cancelling. */
    destructive?: boolean;
    /** Change it to reset the fields (e.g. the id of the row being edited). */
    formKey?: string | number;
    wide?: boolean;
    canSubmit?: boolean;
    /** Called when the save worked, instead of closing the pop-up. */
    onSaved?: () => void;
    children?: ReactNode | ((errors: Errors) => ReactNode);
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={cn(
                    'max-h-[92svh] overflow-y-auto',
                    wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
                )}
            >
                <DialogHeader>
                    <DialogTitle className="text-xl">{title}</DialogTitle>
                    {description && (
                        <DialogDescription>{description}</DialogDescription>
                    )}
                </DialogHeader>

                {action && (
                    <Form
                        key={`${formKey ?? 'form'}-${open}`}
                        {...action}
                        options={{ preserveScroll: true }}
                        onSuccess={() =>
                            onSaved ? onSaved() : onOpenChange(false)
                        }
                        className="grid gap-5"
                    >
                        {({ processing, errors }) => (
                            <>
                                {typeof children === 'function'
                                    ? children(errors)
                                    : children}

                                <DialogFooter className="gap-2 pt-1">
                                    <DialogClose asChild>
                                        <Button
                                            variant="outline"
                                            type="button"
                                            className="h-12 rounded-xl px-5 text-base"
                                        >
                                            {t('Cancel')}
                                        </Button>
                                    </DialogClose>
                                    <Button
                                        type="submit"
                                        variant={
                                            destructive
                                                ? 'destructive'
                                                : 'default'
                                        }
                                        disabled={processing || !canSubmit}
                                        className="h-12 rounded-xl px-6 text-base font-bold"
                                    >
                                        {processing && <Spinner />}
                                        {submitLabel}
                                    </Button>
                                </DialogFooter>
                            </>
                        )}
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    );
}
