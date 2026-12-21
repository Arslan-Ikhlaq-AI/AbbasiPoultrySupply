import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    QuantityInput,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { ManualBill } from '@/components/orders/manual-bill';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    deliveryWeight,
    formatBaseQty,
    formatDeliveryQty,
    rateText,
    weightRuleText,
} from '@/lib/poultry';
import type { Order, OrderItem } from '@/types/app';
import { cn } from '@/lib/utils';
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
    canSetBill = false,
}: {
    order: Order | null;
    onClose: () => void;
    /** The office may type the bill by hand; a driver only sees it. */
    canSetBill?: boolean;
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
                order && (
                    <DeliverFields
                        order={order}
                        errors={errors}
                        canSetBill={canSetBill}
                    />
                )
            }
        </FormDialog>
    );
}

function DeliverFields({
    order,
    errors,
    canSetBill,
}: {
    order: Order;
    errors: Record<string, string>;
    canSetBill: boolean;
}) {
    const [delivered, setDelivered] = useState<Record<number, number | null>>(
        () => Object.fromEntries(order.items.map((i) => [i.id, i.quantity])),
    );

    // Only stock on a vehicle can turn out to be less than the order.
    const onTrip = (order.trip_id ?? order.trip?.id ?? null) !== null;

    const broiler = order.items.find((i) => i.poultry_type === 'broiler');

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
                                    quantity: formatDeliveryQty(
                                        item.poultry_type,
                                        item.quantity,
                                        item.kg_per_maund,
                                    ),
                                    // The rate the customer pays, after any discount.
                                    rate:
                                        item.net_rate === null
                                            ? ''
                                            : ` · ${rateText(item.poultry_type, item.net_rate)}`,
                                })}
                            </span>
                        </div>
                        <Field
                            label={t('Delivered')}
                            error={
                                errors[`items.${i}.delivered_quantity`] ??
                                errors[`items.${i}.delivered_weight`]
                            }
                        >
                            <QuantityInput
                                type={item.poultry_type}
                                name={`items[${i}][delivered_quantity]`}
                                unitName={`items[${i}][unit]`}
                                weightName={`items[${i}][delivered_weight]`}
                                defaultValue={item.quantity}
                                delivery
                                kgPerMaund={item.kg_per_maund}
                                autoFocus={i === 0}
                                onChange={(quantity) =>
                                    setDelivered((d) => ({
                                        ...d,
                                        [item.id]: quantity,
                                    }))
                                }
                            />
                        </Field>
                        {onTrip && isShort(item, delivered[item.id]) && (
                            <NothingLeft
                                name={`items[${i}][nothing_left]`}
                                missing={formatBaseQty(
                                    item.poultry_type,
                                    deliveryWeight(
                                        item.poultry_type,
                                        item.quantity -
                                            (delivered[item.id] ?? 0),
                                        item.kg_per_maund,
                                    ),
                                )}
                            />
                        )}
                    </div>
                ))}
            </div>

            {broiler && (
                <p className="text-xs font-medium text-muted-foreground">
                    {weightRuleText(broiler.kg_per_maund)}{' '}
                    {t('The bill is for the full maund.')}
                </p>
            )}

            {canSetBill ? (
                <ManualBill
                    calculated={total}
                    manual={order.manual_amount}
                    error={errors.bill_amount}
                />
            ) : (
                <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3">
                    <span className="text-sm font-semibold text-muted-foreground">
                        {t('Bill for this delivery')}
                    </span>
                    <span className="text-xl font-bold tabular-nums">
                        {formatRupees(Math.round(order.manual_amount ?? total))}
                    </span>
                </div>
            )}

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

/** Less than ordered was handed over (a few grams aside). */
function isShort(item: OrderItem, delivered: number | null): boolean {
    return delivered !== null && delivered < item.quantity - 0.01;
}

/**
 * Shown when less than the order was given. Ticked, it says the vehicle had no
 * more: what the trip still shows of that type is saved as weight loss at once.
 * Left open, the rest stays in the vehicle and is weighed when it is unloaded.
 */
function NothingLeft({ name, missing }: { name: string; missing: string }) {
    const [on, setOn] = useState(false);

    return (
        <label
            className={cn(
                'flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3',
                on && 'border-status-warning bg-status-warning/10',
            )}
        >
            <Checkbox
                className="mt-0.5 size-5"
                checked={on}
                onCheckedChange={(checked) => setOn(checked === true)}
            />
            <span>
                <span className="block text-sm font-semibold">
                    {t('The vehicle had no more (:missing short)', { missing })}
                </span>
                <span className="block text-xs text-muted-foreground">
                    {t(
                        'What is missing is saved as weight loss. Leave this open if the rest is still in the vehicle.',
                    )}
                </span>
            </span>
            {on && <input type="hidden" name={name} value="1" />}
        </label>
    );
}
