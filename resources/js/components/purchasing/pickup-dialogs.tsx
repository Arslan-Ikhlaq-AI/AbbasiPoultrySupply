import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { Field, FormDialog, QuantityInput, TypeBadge } from '@/components/app';
import { GuaranteeToggle } from '@/components/purchasing/guarantee';
import { RateInput } from '@/components/purchasing/rate-input';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { Input } from '@/components/ui/input';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatQty,
    formatQtyLong,
    formatTradeRate,
    POULTRY,
    rateSuffix,
} from '@/lib/poultry';
import type { Pickup } from '@/types/app';

type DialogProps = {
    item: Pickup | null;
    onClose: () => void;
};

/** Who and what, at the top of every pickup pop-up. */
function PickupSummary({ item }: { item: Pickup }) {
    return (
        <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 p-3 ps-4">
            <VendorAvatar name={item.vendor.name} className="size-11" />
            <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{item.vendor.name}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums">
                    <TypeBadge type={item.poultry_type} />
                    {formatQtyLong(item.poultry_type, item.quantity)}
                </p>
            </div>
            {item.rate !== null && (
                <span className="shrink-0 text-end text-sm font-bold tabular-nums">
                    {formatTradeRate(item.poultry_type, item.rate)}
                    <span className="text-xs font-medium text-muted-foreground">
                        {rateSuffix(item.poultry_type)}
                    </span>
                </span>
            )}
        </div>
    );
}

/** "Collected": how much was really picked up, and what it costs. */
export function CollectDialog({ item, onClose }: DialogProps) {
    return (
        <FormDialog
            open={item !== null}
            onOpenChange={(open) => !open && onClose()}
            title={
                item?.status === 'collected'
                    ? t('Correct collected amount')
                    : t('Collected from vendor')
            }
            description={
                item?.status === 'collected'
                    ? t(
                          'Change the amount the driver picked up. The purchase and stock follow.',
                      )
                    : t('Enter how much the driver really picked up.')
            }
            action={
                item ? PurchasePlanController.collectItem.form(item.id) : null
            }
            submitLabel={t('Save')}
            formKey={item?.id}
        >
            {(errors) => item && <CollectFields item={item} errors={errors} />}
        </FormDialog>
    );
}

function CollectFields({
    item,
    errors,
}: {
    item: Pickup;
    errors: Record<string, string>;
}) {
    // Correcting starts from what was entered; a new collection from the plan.
    const start = item.collected_quantity ?? item.quantity;
    const [quantity, setQuantity] = useState<number | null>(start);
    const [onGuarantee, setOnGuarantee] = useState(item.on_guarantee);
    const cost = (quantity ?? 0) * (item.rate ?? 0);
    const difference = (quantity ?? 0) - item.quantity;

    return (
        <>
            <PickupSummary item={item} />
            <input
                type="hidden"
                name="poultry_type"
                value={item.poultry_type}
            />
            <Field
                label={t('How much was collected?')}
                htmlFor="collect-quantity"
                error={errors.quantity ?? errors.unit}
                hint={
                    quantity !== null && difference !== 0
                        ? difference > 0
                            ? t(':quantity more than planned', {
                                  quantity: formatQty(
                                      item.poultry_type,
                                      difference,
                                  ),
                              })
                            : t(':quantity less than planned', {
                                  quantity: formatQty(
                                      item.poultry_type,
                                      -difference,
                                  ),
                              })
                        : undefined
                }
            >
                <QuantityInput
                    id="collect-quantity"
                    type={item.poultry_type}
                    defaultValue={start}
                    onChange={setQuantity}
                    autoFocus
                />
            </Field>

            <GuaranteeToggle
                defaultOn={item.on_guarantee}
                onChange={setOnGuarantee}
            />

            <div className="flex items-center justify-between gap-4 rounded-2xl bg-status-good/[0.08] px-5 py-4">
                <span className="text-sm font-semibold">
                    {onGuarantee
                        ? t('To pay the vendor, if all of it is delivered')
                        : t('To pay the vendor')}
                </span>
                <span className="text-2xl font-bold text-status-good-text tabular-nums">
                    {formatRupees(Math.round(cost))}
                </span>
            </div>

            <Field
                label={t('Note')}
                htmlFor="collect-note"
                error={errors.note}
                optional
            >
                <Input
                    id="collect-note"
                    name="note"
                    maxLength={500}
                    defaultValue={item.note ?? ''}
                    className="h-12 rounded-xl"
                />
            </Field>
        </>
    );
}

/** Change the quantity, rate or note of a pickup. */
export function EditDialog({ item, onClose }: DialogProps) {
    return (
        <FormDialog
            open={item !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Change this pickup')}
            description={
                item
                    ? `${item.vendor.name} · ${POULTRY[item.poultry_type].label}`
                    : ''
            }
            action={
                item ? PurchasePlanController.updateItem.form(item.id) : null
            }
            submitLabel={t('Save')}
            formKey={item?.id}
        >
            {(errors) =>
                item && (
                    <>
                        <input
                            type="hidden"
                            name="poultry_type"
                            value={item.poultry_type}
                        />
                        <div className="grid gap-5">
                            <Field
                                label={t('How much to buy')}
                                htmlFor="edit-quantity"
                                error={errors.quantity ?? errors.unit}
                            >
                                <QuantityInput
                                    id="edit-quantity"
                                    type={item.poultry_type}
                                    defaultValue={item.quantity}
                                    autoFocus={item.rate !== null}
                                />
                            </Field>
                            <Field
                                label={t('Rate')}
                                htmlFor="edit-rate"
                                error={errors.rate}
                            >
                                <RateInput
                                    id="edit-rate"
                                    type={item.poultry_type}
                                    submitBase
                                    defaultValue={item.rate}
                                />
                            </Field>
                        </div>
                        <GuaranteeToggle defaultOn={item.on_guarantee} />
                        <Field
                            label={t('Note')}
                            htmlFor="edit-note"
                            error={errors.note}
                            optional
                        >
                            <Input
                                id="edit-note"
                                name="note"
                                maxLength={500}
                                defaultValue={item.note ?? ''}
                                className="h-12 rounded-xl"
                            />
                        </Field>
                    </>
                )
            }
        </FormDialog>
    );
}

/** "Remove from the plan?" */
export function RemoveDialog({ item, onClose }: DialogProps) {
    return (
        <FormDialog
            open={item !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Remove from the plan?')}
            description={
                item
                    ? t(
                          ':name: :quantity of :label will be taken off the plan.',
                          {
                              name: item.vendor.name,
                              quantity: formatQtyLong(
                                  item.poultry_type,
                                  item.quantity,
                              ),
                              label: POULTRY[
                                  item.poultry_type
                              ].label.toLowerCase(),
                          },
                      )
                    : ''
            }
            action={
                item ? PurchasePlanController.destroyItem.form(item.id) : null
            }
            submitLabel={t('Remove')}
            destructive
        />
    );
}
