import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    QuantityInput,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatRate, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, rateSuffix } from '@/lib/poultry';
import type { Order } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

const METHODS = [
    { value: 'cash', label: t('Cash') },
    { value: 'bank', label: t('Bank transfer') },
    { value: 'online', label: t('JazzCash / Easypaisa') },
    { value: 'cheque', label: t('Cheque') },
];

/**
 * "Delivered": how much was really handed over and how much money was taken.
 * Used on the Orders page and on the driver's screen (different `action`).
 */
export function DeliverDialog({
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
            title={t('Mark as delivered')}
            description={
                order
                    ? t(':name · order :number', {
                          name: order.customer?.name ?? '',
                          number: order.number,
                      })
                    : ''
            }
            action={order ? action(order.id) : null}
            submitLabel={t('Save delivery')}
            formKey={order?.id}
        >
            {(errors) =>
                order && <DeliverFields order={order} errors={errors} />
            }
        </FormDialog>
    );
}

function DeliverFields({
    order,
    errors,
}: {
    order: Order;
    errors: Record<string, string>;
}) {
    const [delivered, setDelivered] = useState<Record<number, number | null>>(
        () => Object.fromEntries(order.items.map((i) => [i.id, i.quantity])),
    );

    const total = order.items.reduce(
        (sum, item) =>
            sum + (delivered[item.id] ?? 0) * (item.net_rate ?? item.rate ?? 0),
        0,
    );

    return (
        <>
            <div className="grid gap-3">
                {order.items.map((item, i) => (
                    <div
                        key={item.id}
                        className="grid gap-2 rounded-xl border bg-muted/30 p-3"
                    >
                        <input
                            type="hidden"
                            name={`items[${i}][id]`}
                            value={item.id}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <TypeBadge type={item.poultry_type} />
                            <span className="text-xs font-medium text-muted-foreground">
                                {t('Ordered :quantity:rate', {
                                    quantity: formatQty(
                                        item.poultry_type,
                                        item.quantity,
                                    ),
                                    // The rate the customer pays, after any discount.
                                    rate:
                                        item.net_rate === null
                                            ? ''
                                            : ` · ${formatRate(item.net_rate)}${rateSuffix(item.poultry_type)}`,
                                })}
                            </span>
                        </div>
                        <Field
                            label={t('Delivered')}
                            error={errors[`items.${i}.delivered_quantity`]}
                        >
                            <QuantityInput
                                type={item.poultry_type}
                                name={`items[${i}][delivered_quantity]`}
                                unitName={`items[${i}][unit]`}
                                defaultValue={item.quantity}
                                autoFocus={i === 0}
                                onChange={(quantity) =>
                                    setDelivered((d) => ({
                                        ...d,
                                        [item.id]: quantity,
                                    }))
                                }
                            />
                        </Field>
                    </div>
                ))}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3">
                <span className="text-sm font-semibold text-muted-foreground">
                    {t('Bill for this delivery')}
                </span>
                <span className="text-xl font-bold tabular-nums">
                    {formatRupees(Math.round(total))}
                </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Money received now')}
                    htmlFor="deliver-amount"
                    error={errors.amount_collected}
                    hint={t('Leave 0 if the customer will pay later.')}
                >
                    <div className="relative">
                        <RupeePrefix />
                        <Input
                            id="deliver-amount"
                            name="amount_collected"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="1"
                            defaultValue="0"
                            className={moneyInputClass}
                        />
                    </div>
                </Field>
                <Field label={t('Paid by')} error={errors.method}>
                    <Select name="method" defaultValue="cash">
                        <SelectTrigger className="h-12 w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {METHODS.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                    {t(m.label)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
            </div>
        </>
    );
}
