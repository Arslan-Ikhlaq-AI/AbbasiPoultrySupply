import { CheckCircle2, Plus, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { stillNeeded } from '@/components/purchasing/plan-add-dialog';
import type { PlanNeed } from '@/components/purchasing/plan-add-dialog';
import { PlanStockDialog } from '@/components/purchasing/plan-stock-dialog';
import { t } from '@/lib/i18n';
import { formatQty, POULTRY } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/**
 * "What we need": per type, what customers ordered against what comes from
 * the warehouse and what is already planned, as one bar each. Each type can
 * skip the warehouse stock, use part of it, or buy extra for it. A short type
 * offers a button that opens "Add vendor" on that type.
 */
export function PlanNeeds({
    planId,
    needs,
    onBuy,
    className,
}: {
    planId: number;
    needs: PlanNeed[];
    onBuy: (type: PoultryType) => void;
    className?: string;
}) {
    const [editing, setEditing] = useState<PlanNeed | null>(null);

    return (
        <Panel className={className}>
            <PanelHeader
                title={t('What we need')}
                description={t(
                    'Customer orders against stock and the plan. Press “Stock” to skip or add warehouse stock.',
                )}
            />
            <ul className="grid gap-1 px-3 pt-3 pb-3 sm:px-4 sm:pb-4">
                {needs.map((need) => (
                    <NeedRow
                        key={need.poultry_type}
                        need={need}
                        onBuy={() => onBuy(need.poultry_type)}
                        onStock={() => setEditing(need)}
                    />
                ))}
            </ul>

            <PlanStockDialog
                planId={planId}
                need={editing}
                onClose={() => setEditing(null)}
            />
        </Panel>
    );
}

function NeedRow({
    need,
    onBuy,
    onStock,
}: {
    need: PlanNeed;
    onBuy: () => void;
    onStock: () => void;
}) {
    const type = need.poultry_type;
    const info = POULTRY[type];
    const Icon = info.icon;
    const short = stillNeeded(need);
    // What has to be covered: the orders, plus anything extra for the warehouse.
    const target = need.ordered + need.for_stock;
    const hasWork = target > 0;
    const skipped = need.stock_mode === 'skip' && need.in_warehouse > 0;

    // Shares of the target, capped so the bar never overflows.
    const share = (value: number) =>
        hasWork ? Math.min(100, (value / target) * 100) : 0;
    const stockShare = share(need.from_stock);
    const planShare = Math.min(100 - stockShare, share(need.planned));

    return (
        <li className="rounded-xl px-2 py-2.5 sm:px-3">
            <div className="flex items-center gap-3">
                <span
                    className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg',
                        info.chip,
                    )}
                >
                    <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-bold">
                            {info.label}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {need.ordered > 0
                                ? t(':quantity ordered', {
                                      quantity: formatQty(type, need.ordered),
                                  })
                                : t('No orders')}
                        </span>
                    </p>
                    <div
                        className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted"
                        role="img"
                        aria-label={
                            hasWork
                                ? t(':percent% covered by stock and the plan', {
                                      percent: Math.round(
                                          stockShare + planShare,
                                      ),
                                  })
                                : t('No orders')
                        }
                    >
                        <span
                            className="h-full bg-foreground/25"
                            style={{ width: `${stockShare}%` }}
                        />
                        <span
                            className={cn('h-full', info.dot)}
                            style={{ width: `${planShare}%` }}
                        />
                    </div>
                </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 ps-12 text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground tabular-nums">
                    <span
                        className="size-2 rounded-full bg-foreground/25"
                        aria-hidden="true"
                    />
                    {skipped
                        ? t('Stock skipped')
                        : t('Stock :quantity', {
                              quantity: formatQty(type, need.from_stock),
                          })}
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground tabular-nums">
                    <span
                        className={cn('size-2 rounded-full', info.dot)}
                        aria-hidden="true"
                    />
                    {t('Planned :quantity', {
                        quantity: formatQty(type, need.planned),
                    })}
                </span>
                {need.for_stock > 0 && (
                    <span className="font-semibold text-brand-blue tabular-nums dark:text-blue-300">
                        {t('+:quantity for warehouse', {
                            quantity: formatQty(type, need.for_stock),
                        })}
                    </span>
                )}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 ps-12 text-xs">
                <button
                    type="button"
                    onClick={onStock}
                    aria-label={t(':type stock in this plan', {
                        type: info.label,
                    })}
                    className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                        need.stock_mode !== 'auto' || need.for_stock > 0
                            ? 'border-primary/40 bg-primary/[0.06] text-primary'
                            : 'text-muted-foreground',
                    )}
                >
                    <SlidersHorizontal
                        className="size-3.5"
                        aria-hidden="true"
                    />
                    {t('Stock')}
                </button>
                {short > 0 ? (
                    <button
                        type="button"
                        onClick={onBuy}
                        className="inline-flex items-center gap-1 rounded-full bg-status-warning/20 px-2.5 py-1 font-bold text-status-warning-text transition-colors hover:bg-status-warning/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                        <Plus className="size-3.5" aria-hidden="true" />
                        {t('Buy :short more', {
                            short: formatQty(type, short),
                        })}
                    </button>
                ) : (
                    hasWork && (
                        <span className="inline-flex items-center gap-1 font-bold text-status-good-text">
                            <CheckCircle2
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {t('Covered')}
                        </span>
                    )
                )}
            </div>
        </li>
    );
}
