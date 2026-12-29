import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    RupeePrefix,
} from '@/components/app';
import { Input } from '@/components/ui/input';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Order } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

/**
 * The bill of one delivery. It follows the rate until another amount is typed
 * over it. Sends `manual_bill` (1 / 0) and `bill_amount`.
 */
export function ManualBill({
    calculated,
    manual,
    error,
    autoFocus = false,
}: {
    /** The bill by the rate. */
    calculated: number;
    /** The amount already typed by hand, or null. */
    manual: number | null;
    error?: string;
    autoFocus?: boolean;
}) {
    // null = nothing typed: the box shows the bill by the rate.
    const [typed, setTyped] = useState<string | null>(
        manual === null ? null : String(manual),
    );
    const byHand = typed !== null;

    return (
        <div className="grid gap-3 rounded-xl bg-muted px-4 py-3">
            <input
                type="hidden"
                name="manual_bill"
                value={byHand ? '1' : '0'}
            />
            <Field
                label={t('Bill for this delivery')}
                htmlFor="bill-amount"
                error={error}
                hint={
                    byHand
                        ? t(
                              'The customer pays this amount, whatever the rate and weight say.',
                          )
                        : t(
                              'Worked out from the rate. Type another amount to change it.',
                          )
                }
            >
                <div className="relative">
                    <RupeePrefix />
                    <Input
                        id="bill-amount"
                        name={byHand ? 'bill_amount' : undefined}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        required
                        autoFocus={autoFocus}
                        value={typed ?? String(Math.round(calculated))}
                        onChange={(e) => setTyped(e.target.value)}
                        className={cn(moneyInputClass, 'bg-card')}
                    />
                </div>
            </Field>
            {byHand && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-muted-foreground">
                    <span className="tabular-nums">
                        {t('Bill by the rate')}:{' '}
                        {formatRupees(Math.round(calculated))}
                    </span>
                    <button
                        type="button"
                        onClick={() => setTyped(null)}
                        className="rounded-md text-primary underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                        {t('Use the bill by the rate')}
                    </button>
                </div>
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
                            autoFocus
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
