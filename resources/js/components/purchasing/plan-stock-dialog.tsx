import type { LucideIcon } from 'lucide-react';
import { Ban, PackagePlus, SlidersHorizontal, Warehouse } from 'lucide-react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { Field, FormDialog, QuantityInput } from '@/components/app';
import type {
    PlanNeed,
    StockMode,
} from '@/components/purchasing/plan-add-dialog';
import { t } from '@/lib/i18n';
import { formatQty, formatQtyLong, POULTRY } from '@/lib/poultry';
import { cn } from '@/lib/utils';

const MODES: {
    value: StockMode;
    title: string;
    hint: string;
    icon: LucideIcon;
}[] = [
    {
        value: 'auto',
        title: t('Use warehouse stock first'),
        hint: t('Take what the warehouse has, buy only the rest'),
        icon: Warehouse,
    },
    {
        value: 'skip',
        title: t('Skip warehouse stock'),
        hint: t('Keep the stock, buy everything fresh from vendors'),
        icon: Ban,
    },
    {
        value: 'custom',
        title: t('Use only part of it'),
        hint: t('Say how much to take from the warehouse'),
        icon: SlidersHorizontal,
    },
];

/**
 * How today's plan uses the warehouse for one type: use the stock first,
 * skip it, or use only part of it; and how much extra to buy to fill the
 * warehouse. "Still to buy" follows the choice.
 */
export function PlanStockDialog({
    planId,
    need,
    onClose,
}: {
    planId: number;
    need: PlanNeed | null;
    onClose: () => void;
}) {
    return (
        <FormDialog
            open={need !== null}
            onOpenChange={(open) => !open && onClose()}
            title={
                need
                    ? t(':type stock in this plan', {
                          type: POULTRY[need.poultry_type].label,
                      })
                    : ''
            }
            description={t(
                'Choose whether the warehouse covers part of the orders, and whether to buy extra to keep in it.',
            )}
            action={need ? PurchasePlanController.stock.form(planId) : null}
            formKey={need?.poultry_type}
            submitLabel={t('Save')}
        >
            {(errors) => need && <StockFields need={need} errors={errors} />}
        </FormDialog>
    );
}

function StockFields({
    need,
    errors,
}: {
    need: PlanNeed;
    errors: Record<string, string>;
}) {
    const type = need.poultry_type;
    const available = Math.max(0, need.in_warehouse);
    const [mode, setMode] = useState<StockMode>(need.stock_mode);
    const [use, setUse] = useState<number | null>(need.stock_use);
    const [extra, setExtra] = useState<number | null>(
        need.for_stock > 0 ? need.for_stock : null,
    );

    // The same sum the server makes, so the person sees the result straight away.
    const wanted =
        mode === 'skip' ? 0 : mode === 'custom' ? (use ?? 0) : available;
    const fromStock = Math.max(0, Math.min(wanted, available, need.ordered));
    const toBuy = Math.max(
        0,
        Math.round(
            (need.ordered - fromStock + (extra ?? 0) - need.planned) * 100,
        ) / 100,
    );

    return (
        <>
            <input type="hidden" name="poultry_type" value={type} />
            <input type="hidden" name="mode" value={mode} />

            <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-muted px-4 py-3">
                    <dt className="text-xs font-semibold text-muted-foreground">
                        {t('In warehouse now')}
                    </dt>
                    <dd className="mt-0.5 text-lg font-bold tabular-nums">
                        {formatQtyLong(type, need.in_warehouse)}
                    </dd>
                </div>
                <div className="rounded-xl bg-muted px-4 py-3">
                    <dt className="text-xs font-semibold text-muted-foreground">
                        {t('Customers ordered')}
                    </dt>
                    <dd className="mt-0.5 text-lg font-bold tabular-nums">
                        {formatQtyLong(type, need.ordered)}
                    </dd>
                </div>
            </dl>

            <Field label={t('Warehouse stock')} error={errors.mode}>
                <div
                    role="radiogroup"
                    aria-label={t('Warehouse stock')}
                    className="grid gap-2"
                >
                    {MODES.map((m) => {
                        const Icon = m.icon;
                        const selected = m.value === mode;

                        return (
                            <button
                                key={m.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => setMode(m.value)}
                                className={cn(
                                    'flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                    selected
                                        ? 'border-primary bg-primary/[0.06]'
                                        : 'border-border bg-card hover:bg-muted',
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex size-9 shrink-0 items-center justify-center rounded-lg',
                                        selected
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    <Icon
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-sm font-bold">
                                        {m.title}
                                    </span>
                                    <span className="block text-xs text-muted-foreground">
                                        {m.hint}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </Field>

            {mode === 'custom' && (
                <Field
                    label={t('How much to take from the warehouse?')}
                    htmlFor="plan-stock-use"
                    error={errors.use ?? errors.use_unit}
                    hint={t('At most :quantity is there.', {
                        quantity: formatQty(type, available),
                    })}
                >
                    <QuantityInput
                        id="plan-stock-use"
                        type={type}
                        name="use"
                        unitName="use_unit"
                        defaultValue={need.stock_use}
                        defaultUnit="kg"
                        onChange={setUse}
                        autoFocus
                    />
                </Field>
            )}

            <Field
                label={t('Buy extra to keep in the warehouse')}
                htmlFor="plan-stock-extra"
                optional
                error={errors.extra ?? errors.extra_unit}
                hint={t(
                    'More than customers ordered. What is left after deliveries comes back to the warehouse.',
                )}
            >
                <QuantityInput
                    id="plan-stock-extra"
                    type={type}
                    name="extra"
                    unitName="extra_unit"
                    required={false}
                    defaultValue={need.for_stock > 0 ? need.for_stock : null}
                    defaultUnit="kg"
                    onChange={setExtra}
                />
            </Field>

            <div className="grid gap-1 rounded-xl border px-4 py-3 text-sm">
                <p className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                        {t('From the warehouse')}
                    </span>
                    <span className="font-semibold tabular-nums">
                        {formatQty(type, fromStock)}
                    </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                        {t('Already in the plan')}
                    </span>
                    <span className="font-semibold tabular-nums">
                        {formatQty(type, need.planned)}
                    </span>
                </p>
                <p className="mt-1 flex items-center justify-between gap-3 border-t pt-2 text-base font-bold">
                    <span className="flex items-center gap-2">
                        <PackagePlus className="size-4" aria-hidden="true" />
                        {t('Still to buy')}
                    </span>
                    <span
                        className={cn(
                            'tabular-nums',
                            toBuy > 0
                                ? 'text-status-warning-text'
                                : 'text-status-good-text',
                        )}
                    >
                        {formatQtyLong(type, toBuy)}
                    </span>
                </p>
            </div>
        </>
    );
}
