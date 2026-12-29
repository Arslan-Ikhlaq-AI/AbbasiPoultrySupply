import {
    ArrowUpRight,
    HandCoins,
    Pencil,
    ShieldCheck,
    TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import {
    Field,
    FormDialog,
    moneyInputClass,
    Pill,
    QuantityInput,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayShort, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, formatQtyLong, rateText } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Pickup } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

/*
| "On guarantee": the vendor's birds are weak or ill, so they say "sell it, and
| pay me only for what you delivered". We owe nothing at first; when the
| selling is done someone says how much was delivered, kept in our warehouse,
| died and went back. Everything is worked out first and can be changed.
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

/** "90 pcs delivered · 5 pcs in the warehouse · 5 pcs dead / lost", once it is finished. */
export function guaranteeText(item: Pickup): string {
    const type = item.poultry_type;
    const claim = item.guarantee;
    const qty = (value: number) => ({ quantity: formatQty(type, value) });

    return [
        t(':quantity delivered', qty(claim?.delivered ?? 0)),
        claim?.warehouse &&
            t(':quantity in the warehouse', qty(claim.warehouse)),
        claim?.died && t(':quantity dead / lost', qty(claim.died)),
        claim?.finished &&
            claim.given_back > 0 &&
            t(':quantity given back', qty(claim.given_back)),
    ]
        .filter(Boolean)
        .join(' · ');
}

/** Finish the guarantee: where everything went, and what to pay the vendor for it. */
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
                'The numbers are filled in for you. Change any of them.',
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

type Place = 'warehouse' | 'died' | 'given_back';

const round = (value: number) => Math.round(value * 100) / 100;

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
    const [delivered, setDelivered] = useState(start?.delivered ?? collected);
    const [died, setDied] = useState(start?.died ?? 0);
    const [back, setBack] = useState(start?.finished ? start.given_back : 0);
    // What is left goes to the warehouse by itself, until somebody types there.
    const [typed, setTyped] = useState(start?.warehouse ?? 0);
    const [frozen, setFrozen] = useState(0);
    // The boxes keep their own text; a new key makes them show a new number.
    const [version, setVersion] = useState(0);

    const left = round(Math.max(0, collected - delivered));
    const rest = round(Math.max(0, left - died - back));
    const [follows, setFollows] = useState(
        !start?.finished ||
            Math.abs(
                collected -
                    start.delivered -
                    start.died -
                    start.given_back -
                    start.warehouse,
            ) <= 0.02,
    );
    const warehouse = follows ? rest : typed;
    const missing = round(collected - delivered - warehouse - died - back);
    const tooMuch = missing < -0.02;

    const putAll = (place: Place) => {
        setFollows(true);
        setDied(place === 'died' ? left : 0);
        setBack(place === 'given_back' ? left : 0);
        setVersion((v) => v + 1);
    };

    return (
        <>
            <input type="hidden" name="poultry_type" value={type} />
            <div className="rounded-2xl border bg-muted/40 p-3 ps-4">
                <p className="text-lg font-bold">{item.vendor.name}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-base font-semibold tabular-nums">
                    <TypeBadge type={type} />
                    {t('Picked :quantity', {
                        quantity: formatQtyLong(type, collected),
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
                label={t('Delivered to customers')}
                htmlFor="guarantee-delivered"
                error={errors.delivered ?? errors.delivered_unit}
            >
                <QuantityInput
                    id="guarantee-delivered"
                    type={type}
                    name="delivered"
                    unitName="delivered_unit"
                    defaultValue={delivered}
                    onChange={(value) => setDelivered(value ?? 0)}
                />
            </Field>

            {left >= 0.01 && (
                <div className="grid gap-2">
                    <p className="text-base font-bold tabular-nums">
                        {t('Left: :quantity. Where did it go?', {
                            quantity: formatQty(type, left),
                        })}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                        {(
                            [
                                ['warehouse', 'All to warehouse'],
                                ['died', 'All dead / lost'],
                                ['given_back', 'All back to vendor'],
                            ] as [Place, string][]
                        ).map(([place, label]) => (
                            <Button
                                key={place}
                                type="button"
                                variant="outline"
                                onClick={() => putAll(place)}
                                className="h-auto min-h-11 rounded-xl px-2 py-1.5 text-sm font-semibold whitespace-normal"
                            >
                                {t(label)}
                            </Button>
                        ))}
                    </div>
                </div>
            )}

            <Field
                label={t('Dead / lost')}
                htmlFor="guarantee-died"
                error={errors.died ?? errors.died_unit}
                hint={t('We do not pay the vendor for this.')}
            >
                <QuantityInput
                    key={version}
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
                label={t('Given back to vendor')}
                htmlFor="guarantee-back"
                error={errors.given_back ?? errors.given_back_unit}
                hint={t('We do not pay the vendor for this.')}
            >
                <QuantityInput
                    key={version}
                    id="guarantee-back"
                    type={type}
                    name="given_back"
                    unitName="given_back_unit"
                    defaultValue={back}
                    required={false}
                    onChange={(value) => setBack(value ?? 0)}
                />
            </Field>
            <Field
                label={t('Kept in our warehouse')}
                htmlFor="guarantee-warehouse"
                error={errors.warehouse ?? errors.warehouse_unit}
                hint={t('It is ours now, so we pay for it.')}
            >
                <QuantityInput
                    // Shows the new rest as it changes; stays put once somebody types here.
                    key={`${version}-${follows ? rest : frozen}`}
                    id="guarantee-warehouse"
                    type={type}
                    name="warehouse"
                    unitName="warehouse_unit"
                    defaultValue={warehouse}
                    required={false}
                    onChange={(value) => {
                        if (follows) {
                            setFrozen(rest);
                            setFollows(false);
                        }

                        setTyped(value ?? 0);
                    }}
                />
            </Field>

            {Math.abs(missing) > 0.02 && (
                <p
                    role="alert"
                    className={cn(
                        'rounded-2xl px-5 py-4 text-base font-bold',
                        tooMuch
                            ? 'bg-status-critical/10 text-status-critical-text'
                            : 'bg-status-warning/15 text-status-warning-text',
                    )}
                >
                    {tooMuch
                        ? t('This is :quantity more than was picked.', {
                              quantity: formatQty(type, -missing),
                          })
                        : t(':quantity is not written anywhere yet.', {
                              quantity: formatQty(type, missing),
                          })}
                </p>
            )}

            {showMoney && (
                <ClaimAmount
                    item={item}
                    payable={round(delivered + warehouse)}
                    error={errors.amount}
                />
            )}
        </>
    );
}

/** What the vendor gets: worked out, until the office types another amount. */
function ClaimAmount({
    item,
    payable,
    error,
}: {
    item: Pickup;
    payable: number;
    error?: string;
}) {
    const type = item.poultry_type;
    const calculated = Math.round(payable * (item.rate ?? 0) * 100) / 100;
    // null = as calculated.
    const [agreed, setAgreed] = useState<string | null>(
        item.guarantee?.agreed_amount?.toString() ?? null,
    );
    const changed =
        agreed !== null && agreed !== '' && Number(agreed) !== calculated;

    return (
        <Field
            label={t('Amount to pay the vendor')}
            htmlFor="guarantee-amount"
            error={error}
        >
            {/* Empty = the calculated amount. */}
            <input type="hidden" name="amount" value={changed ? agreed : ''} />
            <div className="relative">
                <RupeePrefix />
                <Input
                    id="guarantee-amount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={agreed ?? String(calculated)}
                    onChange={(e) => setAgreed(e.target.value)}
                    className={cn(moneyInputClass, 'h-14 text-2xl md:text-2xl')}
                />
            </div>
            <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground tabular-nums">
                <span>
                    {t('Calculated: :quantity × :rate = :amount', {
                        quantity: formatQty(type, payable),
                        rate: rateText(type, item.rate ?? 0),
                        amount: formatRupees(calculated),
                    })}
                </span>
                {changed && (
                    <button
                        type="button"
                        onClick={() => setAgreed(null)}
                        className="font-semibold text-primary underline underline-offset-2"
                    >
                        {t('Use the calculated amount')}
                    </button>
                )}
            </p>
        </Field>
    );
}

/**
 * Finished guarantees with the whole sum: picked, where it went, and the amount.
 * Each can be corrected, and paid.
 */
export function GuaranteeClaims({
    items,
    onCorrect,
    onPay,
}: {
    items: Pickup[];
    onCorrect: (item: Pickup) => void;
    onPay: (item: Pickup) => void;
}) {
    if (items.length === 0) {
        return null;
    }

    return (
        <Panel>
            <PanelHeader
                title={t('Guarantee claims')}
                description={t(
                    'What was picked, where it went, and what the vendor gets for it.',
                )}
            />
            <ul className="mt-4 divide-y border-t">
                {items.map((item) => {
                    const type = item.poultry_type;
                    const claim = item.guarantee;
                    const calculated = item.payable_quantity * (item.rate ?? 0);

                    return (
                        <li
                            key={item.id}
                            className="grid gap-3 px-4 py-4 sm:px-6"
                        >
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="text-base font-bold">
                                    {item.vendor.name}
                                </p>
                                <TypeBadge type={type} />
                                <span className="text-sm text-muted-foreground">
                                    {[
                                        item.plan_date &&
                                            formatDayShort(item.plan_date),
                                        item.trip?.driver.name,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </div>
                            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                {[
                                    [t('Picked'), item.collected_quantity ?? 0],
                                    [t('Delivered'), claim?.delivered ?? 0],
                                    [
                                        t('In the warehouse'),
                                        claim?.warehouse ?? 0,
                                    ],
                                    [t('Dead / lost'), claim?.died ?? 0],
                                    [t('Given back'), claim?.given_back ?? 0],
                                ].map(([label, value]) => (
                                    <div
                                        key={label}
                                        className="rounded-xl bg-muted/60 px-3 py-2"
                                    >
                                        <dt className="text-xs text-muted-foreground">
                                            {label}
                                        </dt>
                                        <dd className="font-bold tabular-nums">
                                            {formatQty(type, Number(value))}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="min-w-0 flex-1 basis-48">
                                    <p className="text-lg font-bold tabular-nums">
                                        {t('Total amount: :amount', {
                                            amount: formatRupees(
                                                item.payable_amount,
                                            ),
                                        })}
                                    </p>
                                    <p className="text-sm text-muted-foreground tabular-nums">
                                        {t(
                                            'Calculated: :quantity × :rate = :amount',
                                            {
                                                quantity: formatQty(
                                                    type,
                                                    item.payable_quantity,
                                                ),
                                                rate: rateText(
                                                    type,
                                                    item.rate ?? 0,
                                                ),
                                                amount: formatRupees(
                                                    calculated,
                                                ),
                                            },
                                        )}
                                    </p>
                                </div>
                                <Button
                                    variant="outline"
                                    onClick={() => onCorrect(item)}
                                    className="h-11 rounded-xl px-5 font-bold"
                                >
                                    <Pencil />
                                    {t('Edit')}
                                </Button>
                                <Button
                                    onClick={() => onPay(item)}
                                    className="h-11 rounded-xl px-5 font-bold"
                                >
                                    <ArrowUpRight />
                                    {t('Pay')}
                                </Button>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </Panel>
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
                    'This is not in the payables yet. Finish it to know what to pay the vendor.',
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
