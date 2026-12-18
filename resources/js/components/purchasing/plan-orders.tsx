import {
    CheckCircle2,
    ShoppingCart,
    SlidersHorizontal,
    Warehouse,
} from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/dashboard/panel';
import { stillNeeded } from '@/components/purchasing/plan-add-dialog';
import type { PlanNeed } from '@/components/purchasing/plan-add-dialog';
import { PlanStockDialog } from '@/components/purchasing/plan-stock-dialog';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, POULTRY } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/**
 * The top of the purchase plan: what the customers ordered for the day, one
 * big tile per poultry type, and how much of it is already covered by the
 * warehouse and by what is bought. A type that is short says how much more
 * to buy; the vendors for it are in step 1.
 */
export function PlanOrders({
    planId,
    needs,
    estimatedCost,
}: {
    planId: number;
    needs: PlanNeed[];
    /** What everything in the plan will cost. */
    estimatedCost: number;
}) {
    const [stock, setStock] = useState<PlanNeed | null>(null);

    return (
        <Panel>
            <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-4 sm:px-6 sm:pt-5">
                <h2 className="text-xl font-bold sm:text-2xl">
                    {t('Customers ordered')}
                </h2>
                {estimatedCost > 0 && (
                    <p className="text-sm font-semibold text-muted-foreground">
                        {t('Expected cost')}{' '}
                        <span className="text-lg font-bold text-foreground tabular-nums">
                            {formatRupees(Math.round(estimatedCost))}
                        </span>
                    </p>
                )}
            </header>

            <ul className="grid gap-3 p-4 sm:grid-cols-3 sm:p-6 sm:pt-4">
                {needs.map((need) => (
                    <OrderTile
                        key={need.poultry_type}
                        need={need}
                        onStock={() => setStock(need)}
                    />
                ))}
            </ul>

            <PlanStockDialog
                planId={planId}
                need={stock}
                onClose={() => setStock(null)}
            />
        </Panel>
    );
}

function OrderTile({ need, onStock }: { need: PlanNeed; onStock: () => void }) {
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
    const boughtShare = Math.min(100 - stockShare, share(need.planned));

    return (
        <li
            className={cn(
                'flex flex-col rounded-2xl border-2 p-4',
                short > 0
                    ? 'border-brand-orange/50 bg-brand-orange/[0.04]'
                    : hasWork
                      ? 'border-status-good/40 bg-status-good/[0.04]'
                      : 'border-border',
            )}
        >
            <div className="flex items-center gap-3">
                <span
                    className={cn(
                        'flex size-12 shrink-0 items-center justify-center rounded-xl',
                        info.chip,
                    )}
                >
                    <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-lg font-bold">{info.label}</span>
            </div>

            <p className="mt-3 text-3xl leading-none font-bold tabular-nums">
                {need.ordered > 0 ? formatQty(type, need.ordered) : '—'}
            </p>
            <p className="mt-1 text-sm font-medium text-muted-foreground">
                {need.ordered > 0 ? t('ordered') : t('No orders')}
            </p>

            <div
                className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={
                    hasWork
                        ? t(':percent% covered by stock and the plan', {
                              percent: Math.round(stockShare + boughtShare),
                          })
                        : t('No orders')
                }
            >
                <span
                    className="h-full bg-foreground/25"
                    style={{ width: `${stockShare}%` }}
                />
                <span
                    className="h-full bg-status-good"
                    style={{ width: `${boughtShare}%` }}
                />
            </div>

            <div className="mt-3 mb-3 grid gap-1.5 text-sm">
                {/* How the plan uses the warehouse: press to change it. */}
                <button
                    type="button"
                    onClick={onStock}
                    aria-label={t(':type stock in this plan', {
                        type: info.label,
                    })}
                    className="-mx-1.5 flex items-center gap-2 rounded-lg px-1.5 py-1 text-start transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                    <Warehouse
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="flex-1 font-medium text-muted-foreground">
                        {t('From warehouse')}
                    </span>
                    <span className="font-bold tabular-nums">
                        {skipped
                            ? t('Not used')
                            : formatQty(type, need.from_stock)}
                    </span>
                    <SlidersHorizontal
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                </button>
                <p className="flex items-center gap-2 py-1">
                    <ShoppingCart
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="flex-1 font-medium text-muted-foreground">
                        {t('Bought')}
                    </span>
                    <span className="font-bold tabular-nums">
                        {formatQty(type, need.planned)}
                    </span>
                </p>
                {need.for_stock > 0 && (
                    <p className="font-semibold text-brand-blue tabular-nums dark:text-blue-300">
                        {t('+:quantity for warehouse', {
                            quantity: formatQty(type, need.for_stock),
                        })}
                    </p>
                )}
            </div>

            {/* The answer in one line: enough, or how much more to buy. */}
            <p
                className={cn(
                    'mt-auto flex items-center gap-2 rounded-xl px-3 py-2.5 text-base font-bold',
                    short > 0
                        ? 'bg-brand-orange text-white'
                        : hasWork
                          ? 'bg-status-good/15 text-status-good-text'
                          : 'bg-muted text-muted-foreground',
                )}
            >
                {short > 0 ? (
                    <>
                        <ShoppingCart
                            className="size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {t('Buy :short more', {
                            short: formatQty(type, short),
                        })}
                    </>
                ) : hasWork ? (
                    <>
                        <CheckCircle2
                            className="size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {t('Enough')}
                    </>
                ) : (
                    t('Nothing to buy')
                )}
            </p>
        </li>
    );
}
