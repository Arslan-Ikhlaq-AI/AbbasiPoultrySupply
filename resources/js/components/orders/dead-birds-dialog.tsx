import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    deliveryWeight,
    formatDeliveryQty,
    fromDeliveryWeight,
    POULTRY,
    rateText,
    UNIT_LABEL,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import type { RouteFormDefinition } from '@/wayfinder';

/** A delivered order, as much of it as the pop-up needs. */
export type DeadBirdsTarget = {
    id: number;
    number: string;
    customer: string;
    /** Already paid on this delivery. */
    paid: number;
    note: string | null;
    items: {
        id: number;
        poultry_type: PoultryType;
        /** Handed over, as stored (kg / pieces). */
        delivered_quantity: number;
        /** The kg this customer gets for a maund of broiler. */
        kg_per_maund: number;
        /** Already written down as dead, as stored. */
        dead_quantity: number;
        /** Taken off for them, typed by hand; null = by the rate. */
        manual_dead_amount: number | null;
        /** What the customer pays per stored kg / piece. */
        net_rate: number | null;
    }[];
};

/**
 * "Dead birds": the customer called after the delivery and some birds were
 * dead. Type the weight they said (kg on their scale; pieces for layer) and
 * the bill comes down by the rate, or by an amount typed by hand. Used on the Orders page and on the collection list.
 */
export function DeadBirdsDialog({
    order,
    onClose,
    action,
}: {
    order: DeadBirdsTarget | null;
    onClose: () => void;
    action: (orderId: number) => RouteFormDefinition<'post'>;
}) {
    return (
        <FormDialog
            open={order !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Dead birds')}
            description={
                order
                    ? t(
                          ':name · order :number. The customer does not pay for dead birds: they come off this bill.',
                          { name: order.customer, number: order.number },
                      )
                    : ''
            }
            action={order ? action(order.id) : null}
            submitLabel={t('Take off the bill')}
            formKey={order?.id}
        >
            {(errors) =>
                order && <DeadBirdsFields order={order} errors={errors} />
            }
        </FormDialog>
    );
}

function DeadBirdsFields({
    order,
    errors,
}: {
    order: DeadBirdsTarget;
    errors: Record<string, string>;
}) {
    // What is typed: kg on the customer's scale, or pieces.
    const [typed, setTyped] = useState<Record<number, string>>(() =>
        Object.fromEntries(
            order.items.map((item) => [
                item.id,
                item.dead_quantity > 0
                    ? String(
                          deliveryWeight(
                              item.poultry_type,
                              item.dead_quantity,
                              item.kg_per_maund,
                          ),
                      )
                    : '',
            ]),
        ),
    );

    // Money to take off, typed by hand. Not in the list = by the rate.
    const [amounts, setAmounts] = useState<Record<number, string>>(() =>
        Object.fromEntries(
            order.items
                .filter((item) => item.manual_dead_amount !== null)
                .map((item) => [item.id, String(item.manual_dead_amount)]),
        ),
    );

    /** The typed weight as it is stored (broiler: a maund in the hand, 38 kg or so, is 40). */
    const stored = (item: DeadBirdsTarget['items'][number]): number => {
        const value = Number(typed[item.id]);

        return typed[item.id] !== '' && Number.isFinite(value) && value > 0
            ? fromDeliveryWeight(item.poultry_type, value, item.kg_per_maund)
            : 0;
    };

    /** The bill of one line before anything is taken off. */
    const lineBill = (item: DeadBirdsTarget['items'][number]): number =>
        Math.round(item.delivered_quantity * (item.net_rate ?? 0) * 100) / 100;

    const offByRate = (item: DeadBirdsTarget['items'][number]): number =>
        Math.min(stored(item), item.delivered_quantity) * (item.net_rate ?? 0);

    /** Typed by hand (only counts once a weight is typed), or by the rate. */
    const lineOff = (item: DeadBirdsTarget['items'][number]): number =>
        stored(item) > 0 && item.id in amounts
            ? Math.max(0, Number(amounts[item.id]) || 0)
            : offByRate(item);

    const full = order.items.reduce((sum, item) => sum + lineBill(item), 0);
    const off = order.items.reduce((sum, item) => sum + lineOff(item), 0);
    const bill = Math.max(0, full - off);
    const tooMuch = order.items.some(
        (item) =>
            stored(item) > item.delivered_quantity + 0.005 ||
            lineOff(item) > lineBill(item) + 0.5,
    );
    // Money already paid above the new bill goes back to the customer as credit.
    const credit = Math.max(0, order.paid - bill);
    const owes = Math.max(0, bill - order.paid);

    return (
        <>
            <div className="grid gap-3">
                {order.items.map((item, i) => {
                    const unit = POULTRY[item.poultry_type].unit;
                    const max = deliveryWeight(
                        item.poultry_type,
                        item.delivered_quantity,
                        item.kg_per_maund,
                    );
                    const over = stored(item) > item.delivered_quantity + 0.005;
                    const byHand = item.id in amounts;

                    return (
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
                                    {t('Delivered :quantity:rate', {
                                        quantity: formatDeliveryQty(
                                            item.poultry_type,
                                            item.delivered_quantity,
                                            item.kg_per_maund,
                                        ),
                                        rate:
                                            item.net_rate === null
                                                ? ''
                                                : ` · ${rateText(item.poultry_type, item.net_rate)}`,
                                    })}
                                </span>
                            </div>
                            <Field
                                label={
                                    unit === 'piece'
                                        ? t('How many were dead?')
                                        : t('How many kg were dead?')
                                }
                                error={
                                    errors[`items.${i}.dead_quantity`] ??
                                    (over
                                        ? t(
                                              'More cannot be dead than was delivered (:max).',
                                              {
                                                  max: `${max} ${UNIT_LABEL[unit]}`,
                                              },
                                          )
                                        : undefined)
                                }
                            >
                                <div className="flex items-center gap-2">
                                    <Input
                                        name={`items[${i}][dead_quantity]`}
                                        type="number"
                                        inputMode="decimal"
                                        step={unit === 'piece' ? '1' : '0.01'}
                                        min="0"
                                        max={max}
                                        autoFocus={i === 0}
                                        value={typed[item.id]}
                                        onChange={(e) =>
                                            setTyped((d) => ({
                                                ...d,
                                                [item.id]: e.target.value,
                                            }))
                                        }
                                        placeholder="0"
                                        className="h-12 min-w-0 flex-1 [appearance:textfield] text-lg font-bold tabular-nums md:text-lg [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                    />
                                    <span className="flex h-12 min-w-16 shrink-0 items-center justify-center rounded-lg border bg-muted px-3 text-sm font-bold text-muted-foreground">
                                        {UNIT_LABEL[unit]}
                                    </span>
                                </div>
                            </Field>
                            {stored(item) > 0 && !over && (
                                <>
                                    <p className="text-xs font-semibold text-status-critical-text tabular-nums">
                                        {t(
                                            byHand
                                                ? 'By the rate it would be :amount'
                                                : ':amount off the bill',
                                            {
                                                amount: `−${formatRupees(Math.round(offByRate(item)))}`,
                                            },
                                        )}
                                    </p>
                                    <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                                        <Checkbox
                                            className="size-5 bg-card"
                                            checked={byHand}
                                            onCheckedChange={(checked) =>
                                                setAmounts((all) => {
                                                    const next = { ...all };

                                                    if (checked === true) {
                                                        next[item.id] = String(
                                                            Math.round(
                                                                offByRate(item),
                                                            ) || '',
                                                        );
                                                    } else {
                                                        delete next[item.id];
                                                    }

                                                    return next;
                                                })
                                            }
                                        />
                                        {t('Type the price by hand')}
                                    </label>
                                    {byHand && (
                                        <Field
                                            label={t('Take off for dead birds')}
                                            htmlFor={`dead-amount-${item.id}`}
                                            error={
                                                errors[
                                                    `items.${i}.dead_amount`
                                                ] ??
                                                (lineOff(item) >
                                                lineBill(item) + 0.5
                                                    ? t(
                                                          'This is more than the bill (:amount).',
                                                          {
                                                              amount: formatRupees(
                                                                  Math.round(
                                                                      lineBill(
                                                                          item,
                                                                      ),
                                                                  ),
                                                              ),
                                                          },
                                                      )
                                                    : undefined)
                                            }
                                            hint={t(
                                                'Exactly this amount comes off the bill, whatever the rate says.',
                                            )}
                                        >
                                            <div className="relative">
                                                <RupeePrefix />
                                                <Input
                                                    id={`dead-amount-${item.id}`}
                                                    name={`items[${i}][dead_amount]`}
                                                    type="number"
                                                    inputMode="decimal"
                                                    min="0.01"
                                                    step="0.01"
                                                    required
                                                    value={amounts[item.id]}
                                                    onChange={(e) =>
                                                        setAmounts((all) => ({
                                                            ...all,
                                                            [item.id]:
                                                                e.target.value,
                                                        }))
                                                    }
                                                    className={moneyInputClass}
                                                />
                                            </div>
                                        </Field>
                                    )}
                                </>
                            )}
                        </div>
                    );
                })}
            </div>

            {order.items.some((item) => item.poultry_type === 'broiler') && (
                <p className="text-xs font-medium text-muted-foreground">
                    {t(
                        'Type the weight the customer says, in kg on their scale.',
                    )}
                </p>
            )}

            <div className="grid gap-1.5 rounded-xl bg-muted px-4 py-3 text-sm">
                <div className="flex items-center justify-between">
                    <span className="font-semibold text-muted-foreground">
                        {t('Bill for what was delivered')}
                    </span>
                    <span className="font-semibold tabular-nums">
                        {formatRupees(Math.round(full))}
                    </span>
                </div>
                <div className="flex items-center justify-between">
                    <span className="font-semibold text-muted-foreground">
                        {t('Dead birds')}
                    </span>
                    <span className="font-semibold text-status-critical-text tabular-nums">
                        −{formatRupees(Math.round(off))}
                    </span>
                </div>
                <div className="flex items-center justify-between border-t pt-1.5">
                    <span className="font-bold">{t('New bill')}</span>
                    <span className="text-xl font-bold tabular-nums">
                        {formatRupees(Math.round(bill))}
                    </span>
                </div>
            </div>

            {!tooMuch && (
                <p className="rounded-xl border px-4 py-3 text-sm font-medium">
                    {credit > 0
                        ? t(
                              'Already paid :paid. The extra :credit becomes the customer’s credit: it pays their older unpaid bills first, then comes off their next delivery. The driver’s cash does not change.',
                              {
                                  paid: formatRupees(order.paid),
                                  credit: formatRupees(Math.round(credit)),
                              },
                          )
                        : order.paid > 0
                          ? t(
                                'Already paid :paid. The customer still owes :owes for this delivery.',
                                {
                                    paid: formatRupees(order.paid),
                                    owes: formatRupees(Math.round(owes)),
                                },
                            )
                          : t(
                                'Not paid yet. The customer will owe :owes for this delivery.',
                                { owes: formatRupees(Math.round(owes)) },
                            )}
                </p>
            )}

            <Field
                label={t('What did the customer say? (optional)')}
                htmlFor="dead-note"
                error={errors.note}
            >
                <Textarea
                    id="dead-note"
                    name="note"
                    rows={2}
                    maxLength={500}
                    defaultValue={order.note ?? ''}
                    placeholder={t(
                        'e.g. Called at 4 pm, 3 birds dead in the crate',
                    )}
                />
            </Field>
        </>
    );
}
