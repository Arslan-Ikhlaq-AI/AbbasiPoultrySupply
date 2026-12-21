import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    RupeePrefix,
} from '@/components/app';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { Order } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

/**
 * The bill of one delivery: by the rate, or an amount typed by hand.
 * Sends `manual_bill` (1 / 0) and `bill_amount`.
 */
export function ManualBill({
    calculated,
    manual,
    error,
    startOn = false,
}: {
    /** The bill by the rate. */
    calculated: number;
    /** The amount already typed by hand, or null. */
    manual: number | null;
    error?: string;
    /** Open with the amount box showing. */
    startOn?: boolean;
}) {
    const [on, setOn] = useState(startOn || manual !== null);

    return (
        <div className="grid gap-3 rounded-xl bg-muted px-4 py-3">
            <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-muted-foreground">
                    {on ? t('Bill by the rate') : t('Bill for this delivery')}
                </span>
                <span
                    className={
                        on
                            ? 'text-sm font-semibold text-muted-foreground tabular-nums'
                            : 'text-xl font-bold tabular-nums'
                    }
                >
                    {formatRupees(Math.round(calculated))}
                </span>
            </div>

            <input type="hidden" name="manual_bill" value={on ? '1' : '0'} />
            <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <Checkbox
                    className="size-5 bg-card"
                    checked={on}
                    onCheckedChange={(checked) => setOn(checked === true)}
                />
                {t('Type the bill by hand')}
            </label>

            {on && (
                <Field
                    label={t('Bill for this delivery')}
                    htmlFor="bill-amount"
                    error={error}
                    hint={t(
                        'The customer pays this amount, whatever the rate and weight say.',
                    )}
                >
                    <div className="relative">
                        <RupeePrefix />
                        <Input
                            id="bill-amount"
                            name="bill_amount"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            required
                            autoFocus
                            defaultValue={
                                manual ??
                                (calculated > 0 ? Math.round(calculated) : '')
                            }
                            className={moneyInputClass}
                        />
                    </div>
                </Field>
            )}
        </div>
    );
}

/** "Set the bill": from the menu of an order, before or after it is delivered. */
export function BillDialog({
    order,
    onClose,
    action,
}: {
    order: Order | null;
    onClose: () => void;
    action: (orderId: number) => RouteFormDefinition<'post'>;
}) {
    return (
        <FormDialog
            open={order !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Set the bill')}
            description={
                order
                    ? t(':name · order :number', {
                          name: order.customer?.name ?? '',
                          number: order.number,
                      })
                    : ''
            }
            action={order ? action(order.id) : null}
            submitLabel={t('Save bill')}
            formKey={order?.id}
        >
            {(errors) =>
                order && (
                    <>
                        <ManualBill
                            calculated={order.rate_amount}
                            manual={order.manual_amount}
                            error={errors.bill_amount}
                            startOn
                        />
                        {order.dead_amount > 0 && (
                            <p className="text-sm text-muted-foreground">
                                {t(
                                    'The dead birds on this order still come off this amount.',
                                )}
                            </p>
                        )}
                        {order.paid_amount > 0 && (
                            <p className="text-sm text-muted-foreground">
                                {t(
                                    'Already paid :paid. Anything paid above the new bill becomes the customer’s credit.',
                                    { paid: formatRupees(order.paid_amount) },
                                )}
                            </p>
                        )}
                    </>
                )
            }
        </FormDialog>
    );
}
