import { Link } from '@inertiajs/react';
import {
    Check,
    CheckCircle2,
    ClipboardList,
    Plus,
    ShoppingCart,
    Star,
    TrendingDown,
} from 'lucide-react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { Field, FormDialog, QuantityInput, TypeBadge } from '@/components/app';
import { GuaranteeToggle } from '@/components/purchasing/guarantee';
import { stillNeeded } from '@/components/purchasing/plan-add-dialog';
import type { PlanNeed } from '@/components/purchasing/plan-add-dialog';
import { StepNote } from '@/components/purchasing/plan-step';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { Button } from '@/components/ui/button';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, formatTradeRate, POULTRY, rateSuffix } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as ratesIndex } from '@/routes/rates';
import type { Pickup, Rate } from '@/types/app';

/** The vendor that was pressed, and how much of its type is still to buy. */
type Picking = { rate: Rate; needed: number };

/**
 * Step 1 of the plan: buy. For every poultry type that is still short it says
 * how much more to buy and shows the day's vendors for it as big cards,
 * cheapest first. Press a vendor, check the number, and it is in the plan.
 */
export function PlanBuy({
    date,
    needs,
    rates,
    items,
    onOther,
}: {
    /** The day of the plan. */
    date: string;
    needs: PlanNeed[];
    /** The day's vendor rates for every type. */
    rates: Rate[];
    /** Every pickup of the plan, to mark the vendors that are already in it. */
    items: Pickup[];
    /** Open the full "Add vendor" pop-up, on a type when given. */
    onOther: (type?: PoultryType) => void;
}) {
    const [picking, setPicking] = useState<Picking | null>(null);
    const short = needs.filter((need) => stillNeeded(need) > 0);
    const active = items.filter((i) => i.status !== 'cancelled');

    if (short.length === 0) {
        const ordered = needs.some((need) => need.ordered > 0);
        const good = ordered || active.length > 0;

        return (
            <>
                <StepNote
                    tone={good ? 'good' : 'muted'}
                    icon={good ? CheckCircle2 : ClipboardList}
                    action={
                        <Button
                            variant="outline"
                            onClick={() => onOther()}
                            className="h-12 rounded-xl bg-card px-5 text-base font-bold text-foreground"
                        >
                            <Plus />
                            {t('Add vendor')}
                        </Button>
                    }
                >
                    {active.length > 0
                        ? t('Everything is bought. Nothing more to buy.')
                        : ordered
                          ? t('The warehouse has enough. Nothing to buy.')
                          : t(
                                'No orders for this day yet. You can still add a vendor: the driver sells it on the way.',
                            )}
                </StepNote>
                <InPlan items={active} />
            </>
        );
    }

    return (
        <>
            {short.map((need) => (
                <BuyType
                    key={need.poultry_type}
                    need={need}
                    date={date}
                    rates={rates.filter(
                        (r) => r.poultry_type === need.poultry_type,
                    )}
                    active={active}
                    onPick={(rate) =>
                        setPicking({ rate, needed: stillNeeded(need) })
                    }
                    onOther={() => onOther(need.poultry_type)}
                />
            ))}

            <Button
                variant="outline"
                onClick={() => onOther()}
                className="h-12 rounded-xl px-5 text-base font-bold sm:justify-self-start"
            >
                <Plus />
                {t('Buy extra, without an order')}
            </Button>

            <InPlan items={active} />

            <FormDialog
                open={picking !== null}
                onOpenChange={(open) => !open && setPicking(null)}
                title={t('Add to plan')}
                description={t('Check the number, then press “Add to plan”.')}
                action={
                    picking ? PurchasePlanController.storeItem.form() : null
                }
                submitLabel={t('Add to plan')}
                formKey={picking?.rate.id}
            >
                {(errors) =>
                    picking && (
                        <QuickAddFields
                            picking={picking}
                            date={date}
                            errors={errors}
                        />
                    )
                }
            </FormDialog>
        </>
    );
}

/** The plan so far in one line: every vendor in it, with how much. */
function InPlan({ items }: { items: Pickup[] }) {
    if (items.length === 0) {
        return null;
    }

    return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed px-3 py-2.5">
            <span className="flex items-center gap-1.5 pe-1 text-sm font-bold text-muted-foreground">
                <ClipboardList className="size-4.5" aria-hidden="true" />
                {t('In the plan')}
            </span>
            {items.map((item) => (
                <span
                    key={item.id}
                    className="inline-flex max-w-full items-center gap-2 rounded-full border bg-card py-1 ps-1 pe-3 text-sm font-bold"
                >
                    <TypeBadge
                        type={item.poultry_type}
                        iconOnly
                        className="px-1.5 py-1"
                    />
                    <span className="min-w-0 truncate">{item.vendor.name}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                        {formatQty(
                            item.poultry_type,
                            item.collected_quantity ?? item.quantity,
                        )}
                    </span>
                </span>
            ))}
        </div>
    );
}

/** One poultry type that is short: how much more, and the vendors to buy it from. */
function BuyType({
    need,
    date,
    rates,
    active,
    onPick,
    onOther,
}: {
    need: PlanNeed;
    date: string;
    /** The day's rates of this type. */
    rates: Rate[];
    active: Pickup[];
    onPick: (rate: Rate) => void;
    onOther: () => void;
}) {
    const type = need.poultry_type;
    const info = POULTRY[type];
    const Icon = info.icon;
    const lowest = Math.min(...rates.map((r) => r.rate));

    // Vendors ticked on the rates page first, then the cheapest.
    const list = [...rates].sort(
        (a, b) =>
            Number(b.is_selected) - Number(a.is_selected) || a.rate - b.rate,
    );

    /** What is already in the plan from this vendor, of this type. */
    const planned = (rate: Rate) =>
        active
            .filter(
                (i) =>
                    i.vendor.id === rate.vendor.id && i.poultry_type === type,
            )
            .reduce((sum, i) => sum + (i.collected_quantity ?? i.quantity), 0);

    return (
        <div className="rounded-2xl border bg-muted/30 p-3 sm:p-4">
            <p className="flex flex-wrap items-center gap-3">
                <span
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-xl',
                        info.chip,
                    )}
                >
                    <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-lg font-bold">{info.label}</span>
                <span className="inline-flex items-center gap-2 rounded-full bg-brand-orange px-3.5 py-1.5 text-base font-bold text-white tabular-nums">
                    <ShoppingCart className="size-4.5" aria-hidden="true" />
                    {t('Buy :short more', {
                        short: formatQty(type, stillNeeded(need)),
                    })}
                </span>
            </p>

            {list.length === 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed bg-card px-4 py-4">
                    <TrendingDown
                        className="size-6 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <p className="min-w-0 flex-1 text-base font-semibold">
                        {t('No vendor rates for this day yet')}
                    </p>
                    <Button asChild className="h-12 rounded-xl px-5 font-bold">
                        <Link href={ratesIndex.url({ query: { date } })}>
                            <TrendingDown />
                            {t('Go to vendor rates')}
                        </Link>
                    </Button>
                </div>
            ) : (
                <ul className="mt-3 grid gap-2.5 md:grid-cols-2 2xl:grid-cols-3">
                    {list.map((rate) => (
                        <li key={rate.id} className="min-w-0">
                            <VendorCard
                                rate={rate}
                                cheapest={
                                    list.length > 1 && rate.rate === lowest
                                }
                                planned={planned(rate)}
                                onPick={() => onPick(rate)}
                            />
                        </li>
                    ))}
                </ul>
            )}

            <Button
                variant="ghost"
                onClick={onOther}
                className="mt-2 h-11 rounded-xl px-3 font-semibold text-muted-foreground"
            >
                <Plus />
                {t('Other vendor')}
            </Button>
        </div>
    );
}

/** A vendor of the day as one big button: name, rate, and a plus to add it. */
function VendorCard({
    rate,
    cheapest,
    planned,
    onPick,
}: {
    rate: Rate;
    cheapest: boolean;
    /** How much is already in the plan from this vendor (kg / pieces). */
    planned: number;
    onPick: () => void;
}) {
    const type = rate.poultry_type;

    return (
        <button
            type="button"
            onClick={onPick}
            className={cn(
                'flex w-full items-center gap-3 rounded-2xl border-2 bg-card p-3 text-start shadow-xs transition-colors hover:border-primary hover:bg-primary/[0.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                rate.is_selected && 'border-primary/50',
            )}
        >
            <VendorAvatar
                name={rate.vendor.name}
                className="size-12 text-base"
            />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-bold">
                    {rate.vendor.name}
                </span>
                <span className="mt-0.5 block text-lg leading-tight font-bold tabular-nums">
                    {formatTradeRate(type, rate.rate)}
                    <span className="text-xs font-medium text-muted-foreground">
                        {rateSuffix(type)}
                    </span>
                </span>
                <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                    {cheapest && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-status-good/15 px-2 py-0.5 text-xs font-bold text-status-good-text">
                            <TrendingDown
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {t('Cheapest')}
                        </span>
                    )}
                    {rate.is_selected && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                            <Star className="size-3.5" aria-hidden="true" />
                            {t('Chosen')}
                        </span>
                    )}
                    {planned > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
                            <Check className="size-3.5" aria-hidden="true" />
                            {t(':quantity in the plan', {
                                quantity: formatQty(type, planned),
                            })}
                        </span>
                    )}
                </span>
            </span>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Plus className="size-6" aria-hidden="true" />
                <span className="sr-only">{t('Add to plan')}</span>
            </span>
        </button>
    );
}

/** The one question of the quick add: how much, already filled in. */
function QuickAddFields({
    picking,
    date,
    errors,
}: {
    picking: Picking;
    date: string;
    errors: Record<string, string>;
}) {
    const { rate, needed } = picking;
    const type = rate.poultry_type;
    // What is still short, or what the vendor has when that is less.
    const start =
        rate.quantity !== null && rate.quantity > 0
            ? Math.min(needed, rate.quantity)
            : needed;
    const [quantity, setQuantity] = useState<number | null>(start);
    const [onGuarantee, setOnGuarantee] = useState(false);

    return (
        <>
            <input type="hidden" name="plan_date" value={date} />
            <input type="hidden" name="vendor_id" value={rate.vendor.id} />
            <input type="hidden" name="poultry_type" value={type} />
            <input type="hidden" name="rate" value={rate.rate} />

            <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 p-3 ps-4">
                <VendorAvatar name={rate.vendor.name} className="size-12" />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-bold">
                        {rate.vendor.name}
                    </p>
                    <p className="text-sm font-semibold text-muted-foreground">
                        {POULTRY[type].label}
                    </p>
                </div>
                <span className="shrink-0 text-end text-lg font-bold tabular-nums">
                    {formatTradeRate(type, rate.rate)}
                    <span className="text-xs font-medium text-muted-foreground">
                        {rateSuffix(type)}
                    </span>
                </span>
            </div>

            <Field
                label={t('How much to buy')}
                htmlFor="quick-quantity"
                error={
                    errors.quantity ??
                    errors.unit ??
                    errors.vendor_id ??
                    errors.rate
                }
            >
                <QuantityInput
                    id="quick-quantity"
                    type={type}
                    defaultValue={start}
                    onChange={setQuantity}
                    autoFocus
                />
            </Field>

            <GuaranteeToggle onChange={setOnGuarantee} />

            <div className="flex items-center justify-between gap-4 rounded-2xl bg-status-good/[0.08] px-5 py-4">
                <span className="text-sm font-semibold">
                    {onGuarantee
                        ? t('To pay the vendor, if all of it is delivered')
                        : t('To pay the vendor')}
                </span>
                <span className="text-2xl font-bold text-status-good-text tabular-nums">
                    {formatRupees(Math.round((quantity ?? 0) * rate.rate))}
                </span>
            </div>
        </>
    );
}
