import { HandCoins, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import {
    Field,
    FormDialog,
    Pill,
    QuantityInput,
    TypeBadge,
} from '@/components/app';
import { formatDayShort, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, formatQtyLong } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Pickup } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

/*
| "On guarantee": the vendor's birds are weak or ill, so they say "sell it, and
| pay me only for what you delivered". We owe nothing at first; when the
| selling is done someone says how much died and how much went back.
*/

/** One big yes/no button for a pickup form; submits `on_guarantee`. */
export function GuaranteeToggle({
    defaultOn = false,
    onChange,
}: {
    defaultOn?: boolean;
    onChange?: (on: boolean) => void;
}) {
    const [on, setOn] = useState(defaultOn);

    return (
        <>
            <input type="hidden" name="on_guarantee" value={on ? '1' : '0'} />
            <button
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => {
                    setOn(!on);
                    onChange?.(!on);
                }}
                className={cn(
                    'flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                    on
                        ? 'border-brand-orange bg-brand-orange/[0.08]'
                        : 'border-border bg-card hover:bg-muted',
                )}
            >
                <ShieldCheck
                    className={cn(
                        'size-6 shrink-0',
                        on ? 'text-brand-orange' : 'text-muted-foreground',
                    )}
                    aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold">
                        {t('On guarantee')}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                        {t(
                            'Weak or ill birds: we pay the vendor only for what is delivered.',
                        )}
                    </span>
                </span>
                <span
                    aria-hidden="true"
                    className={cn(
                        'flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors',
                        on ? 'justify-end bg-brand-orange' : 'bg-border',
                    )}
                >
                    <span className="size-5 rounded-full bg-white shadow-sm" />
                </span>
            </button>
        </>
    );
}

/** Marks a pickup that was taken (or is to be taken) on guarantee. */
export function GuaranteePill({ className }: { className?: string }) {
    return (
        <Pill
            tone="warning"
            icon={ShieldCheck}
            className={cn('text-sm', className)}
        >
            {t('On guarantee')}
        </Pill>
    );
}

/** "300 kg delivered · 40 kg died · 60 kg given back", once it is finished. */
export function guaranteeText(item: Pickup): string {
    const type = item.poultry_type;

    return [
        t(':quantity delivered', {
            quantity: formatQty(type, item.payable_quantity),
        }),
        t(':quantity died', {
            quantity: formatQty(type, item.guarantee?.died ?? 0),
        }),
        t(':quantity given back', {
            quantity: formatQty(type, item.guarantee?.given_back ?? 0),
        }),
    ].join(' · ');
}

/** Finish the guarantee: two numbers, and what to pay the vendor follows. */
export function GuaranteeDialog({
    item,
    action,
    showMoney = true,
    onClose,
}: {
    item: Pickup | null;
    action: (id: number) => RouteFormDefinition<'post'>;
    /** Off for drivers: they only see quantities. */
    showMoney?: boolean;
    onClose: () => void;
}) {
    return (
        <FormDialog
            open={item !== null}
            onOpenChange={(open) => !open && onClose()}
            title={
                item?.guarantee?.finished
                    ? t('Correct the guarantee')
                    : t('Finish the guarantee')
            }
            description={t(
                'Write what died and what goes back to the vendor. We pay for the rest.',
            )}
            action={item ? action(item.id) : null}
            submitLabel={t('Save')}
            formKey={item?.id}
        >
            {(errors) =>
                item && (
                    <GuaranteeFields
                        item={item}
                        errors={errors}
                        showMoney={showMoney}
                    />
                )
            }
        </FormDialog>
    );
}

function GuaranteeFields({
    item,
    errors,
    showMoney,
}: {
    item: Pickup;
    errors: Record<string, string>;
    showMoney: boolean;
}) {
    const type = item.poultry_type;
    const collected = item.collected_quantity ?? 0;
    // As it was when the form opened: a refresh must not change what was typed.
    const [start] = useState(item.guarantee);
    const [died, setDied] = useState(start?.died ?? 0);
    const [back, setBack] = useState(start?.given_back ?? 0);
    const sold = Math.round((collected - died - back) * 100) / 100;
    const tooMuch = sold < -0.02;
    const soldText = formatQty(type, Math.max(0, sold));

    return (
        <>
            <input type="hidden" name="poultry_type" value={type} />
            <div className="rounded-2xl border bg-muted/40 p-3 ps-4">
                <p className="text-lg font-bold">{item.vendor.name}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-base font-semibold tabular-nums">
                    <TypeBadge type={type} />
                    {t('Collected :collected_quantity', {
                        collected_quantity: formatQtyLong(type, collected),
                    })}
                </p>
            </div>

            {(start?.open_orders ?? 0) > 0 && (
                <p className="flex items-start gap-2 rounded-xl bg-status-warning/15 px-4 py-3 text-sm font-semibold text-status-warning-text">
                    <TriangleAlert
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                    />
                    {t(
                        ':count order(s) of this trip are not delivered yet. It is better to finish the guarantee after them.',
                        { count: start?.open_orders ?? 0 },
                    )}
                </p>
            )}

            <Field
                label={t('How much died?')}
                htmlFor="guarantee-died"
                error={errors.died ?? errors.died_unit}
            >
                <QuantityInput
                    id="guarantee-died"
                    type={type}
                    name="died"
                    unitName="died_unit"
                    defaultValue={died}
                    required={false}
                    onChange={(value) => setDied(value ?? 0)}
                />
            </Field>
            <Field
                label={t('How much goes back to the vendor?')}
                htmlFor="guarantee-back"
                error={errors.given_back ?? errors.given_back_unit}
                hint={t(
                    'Could not be delivered. It is taken off the vehicle or the warehouse.',
                )}
            >
                <QuantityInput
                    id="guarantee-back"
                    type={type}
                    name="given_back"
                    unitName="given_back_unit"
                    defaultValue={back}
                    required={false}
                    onChange={(value) => setBack(value ?? 0)}
                />
            </Field>

            {tooMuch ? (
                <p
                    role="alert"
                    className="rounded-2xl bg-status-critical/10 px-5 py-4 text-base font-bold text-status-critical-text"
                >
                    {t('This is more than was collected.')}
                </p>
            ) : (
                <div className="flex items-center justify-between gap-4 rounded-2xl bg-status-good/[0.08] px-5 py-4">
                    <div>
                        <p className="text-sm font-semibold">
                            {showMoney
                                ? t('To pay the vendor')
                                : t('Delivered')}
                        </p>
                        {showMoney && (
                            <p className="text-sm text-muted-foreground tabular-nums">
                                {t(':quantity delivered', {
                                    quantity: soldText,
                                })}
                            </p>
                        )}
                    </div>
                    <span className="text-2xl font-bold text-status-good-text tabular-nums">
                        {showMoney
                            ? formatRupees(
                                  Math.round(
                                      Math.max(0, sold) * (item.rate ?? 0),
                                  ),
                              )
                            : soldText}
                    </span>
                </div>
            )}
        </>
    );
}

/** Pickups whose guarantee nobody has finished: one row each with the button. */
export function OpenGuarantees({
    items,
    onFinish,
}: {
    items: Pickup[];
    onFinish: (item: Pickup) => void;
}) {
    if (items.length === 0) {
        return null;
    }

    return (
        <section className="rounded-2xl border-2 border-brand-orange/50 bg-brand-orange/[0.05] p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
                <ShieldCheck
                    className="size-6 text-brand-orange"
                    aria-hidden="true"
                />
                {t('Taken on guarantee, not finished')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
                {t(
                    'This is not in what we owe yet. Finish it to know what to pay the vendor.',
                )}
            </p>
            <ul className="mt-3 grid gap-2">
                {items.map((item) => (
                    <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3"
                    >
                        <div className="min-w-0 flex-1 basis-48">
                            <p className="truncate text-base font-bold">
                                {item.vendor.name}
                            </p>
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums">
                                <TypeBadge type={item.poultry_type} />
                                {formatQtyLong(
                                    item.poultry_type,
                                    item.collected_quantity ?? 0,
                                )}
                                <span className="font-normal text-muted-foreground">
                                    {[
                                        item.plan_date &&
                                            formatDayShort(item.plan_date),
                                        item.trip?.driver.name,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </p>
                        </div>
                        <FinishGuaranteeButton onClick={() => onFinish(item)} />
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function FinishGuaranteeButton({
    onClick,
    className,
}: {
    onClick: () => void;
    className?: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-orange px-4 text-base font-bold text-white transition-colors hover:bg-brand-orange/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                className,
            )}
        >
            <HandCoins className="size-5" aria-hidden="true" />
            {t('Finish guarantee')}
        </button>
    );
}
