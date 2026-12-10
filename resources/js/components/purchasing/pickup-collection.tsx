import { Clock, PackageCheck, PencilLine, Plus, Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import { Panel } from '@/components/dashboard/panel';
import {
    collectedDifference,
    QuantityDifference,
} from '@/components/purchasing/quantity-difference';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { Button } from '@/components/ui/button';
import { formatRupees, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, POULTRY, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Pickup } from '@/types/app';

/** Vendor · Planned · Collected · Difference · To pay · actions */
const COLUMNS =
    'md:grid md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_13rem] md:items-center md:gap-5';

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * "Collected vs planned": what the drivers really picked up from each vendor
 * against what the plan said, with the difference, the amount to pay, who
 * entered it, and a way to correct it or buy a shortfall elsewhere.
 */
export function PickupCollection({
    items,
    onCorrect,
    onBuyRest,
}: {
    /** Every pickup of the plan; cancelled ones are left out. */
    items: Pickup[];
    /** Open "collected" again to fix the amount. */
    onCorrect: (item: Pickup) => void;
    /** Open "Add vendor" for this type and amount. */
    onBuyRest: (type: PoultryType, quantity: number) => void;
}) {
    const active = items.filter((i) => i.status !== 'cancelled');
    const collected = active
        .filter((i) => i.status === 'collected')
        .sort((a, b) =>
            (b.collected_at ?? '').localeCompare(a.collected_at ?? ''),
        );
    const waiting = active.filter((i) => i.status === 'pending');

    if (active.length === 0) {
        return null;
    }

    const paid = collected.reduce(
        (sum, i) => sum + (i.collected_quantity ?? 0) * (i.rate ?? 0),
        0,
    );
    const plannedForCollected = collected.reduce(
        (sum, i) => sum + i.estimated_amount,
        0,
    );

    return (
        <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-5 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-status-good/12 text-status-good-text">
                        <Scale className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base font-bold">
                            {t('Collected vs planned')}
                        </h2>
                        <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                            {t(
                                'What the drivers really picked up from each vendor.',
                            )}
                        </p>
                    </div>
                </div>
                <p className="rounded-full bg-muted px-3 py-1 text-xs font-bold text-muted-foreground tabular-nums">
                    {t(':collected of :total collected', {
                        collected: collected.length,
                        total: active.length,
                    })}
                </p>
            </div>

            {/* One line per type: planned, collected, still waiting, difference */}
            <TypeTotals items={active} onBuyRest={onBuyRest} />

            {collected.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                    <PackageCheck
                        className="size-9 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <p className="mt-3 text-base font-bold">
                        {t('Nothing collected yet')}
                    </p>
                    <p className="mt-1 max-w-md text-sm text-muted-foreground">
                        {t(
                            'When a driver marks a pickup collected in the app, the real amount shows here next to the plan.',
                        )}
                    </p>
                </div>
            ) : (
                <>
                    <div
                        className={cn(
                            'hidden border-b bg-muted/40 px-6 py-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase',
                            COLUMNS,
                        )}
                        aria-hidden="true"
                    >
                        <span>{t('Vendor')}</span>
                        <span className="text-end">{t('Planned')}</span>
                        <span className="text-end">{t('Collected')}</span>
                        <span>{t('Difference')}</span>
                        <span className="text-end">{t('To pay')}</span>
                        <span />
                    </div>
                    <ul className="divide-y">
                        {collected.map((item) => (
                            <CollectedRow
                                key={item.id}
                                item={item}
                                onCorrect={() => onCorrect(item)}
                                onBuyRest={onBuyRest}
                            />
                        ))}
                    </ul>
                </>
            )}

            {/* Footer: still out, and the money */}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t bg-muted/30 px-5 py-4 text-sm sm:px-6">
                <p className="flex items-center gap-2 text-muted-foreground">
                    <Clock className="size-4 shrink-0" aria-hidden="true" />
                    {waiting.length === 0
                        ? t('Every pickup has been collected.')
                        : waiting.length === 1
                          ? t('1 pickup still waiting: :names', {
                                names: waiting[0].vendor.name,
                            })
                          : t(':count pickups still waiting: :names', {
                                count: waiting.length,
                                names: waiting
                                    .map((i) => i.vendor.name)
                                    .join(', '),
                            })}
                </p>
                {collected.length > 0 && (
                    <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                        <span className="text-muted-foreground">
                            {t('To pay for collected')}
                        </span>
                        <span className="text-lg font-bold">
                            {formatRupees(Math.round(paid))}
                        </span>
                        {Math.round(paid) !==
                            Math.round(plannedForCollected) && (
                            <span className="text-xs text-muted-foreground">
                                {t('planned :amount', {
                                    amount: formatRupees(
                                        Math.round(plannedForCollected),
                                    ),
                                })}
                            </span>
                        )}
                    </p>
                )}
            </div>
        </Panel>
    );
}

function TypeTotals({
    items,
    onBuyRest,
}: {
    items: Pickup[];
    onBuyRest: (type: PoultryType, quantity: number) => void;
}) {
    const rows = POULTRY_TYPES.map((info) => {
        const ofType = items.filter((i) => i.poultry_type === info.value);
        const done = ofType.filter((i) => i.status === 'collected');

        return {
            info,
            count: ofType.length,
            planned: round(ofType.reduce((s, i) => s + i.quantity, 0)),
            collected: round(
                done.reduce((s, i) => s + (i.collected_quantity ?? 0), 0),
            ),
            waiting: round(
                ofType
                    .filter((i) => i.status === 'pending')
                    .reduce((s, i) => s + i.quantity, 0),
            ),
            // Only over what was collected: pending pickups are not short yet.
            difference: round(
                done.reduce(
                    (s, i) => s + (i.collected_quantity ?? 0) - i.quantity,
                    0,
                ),
            ),
            anyCollected: done.length > 0,
        };
    }).filter((r) => r.count > 0);

    return (
        <div className="grid gap-px border-b bg-border sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => {
                const Icon = r.info.icon;
                const share =
                    r.planned > 0
                        ? Math.min(100, (r.collected / r.planned) * 100)
                        : 0;

                return (
                    <div
                        key={r.info.value}
                        className="bg-card px-5 py-4 sm:px-6"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-sm font-bold">
                                <span
                                    className={cn(
                                        'flex size-7 items-center justify-center rounded-lg',
                                        r.info.chip,
                                    )}
                                >
                                    <Icon
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                </span>
                                {r.info.label}
                            </span>
                            {r.anyCollected && (
                                <QuantityDifference
                                    type={r.info.value}
                                    difference={r.difference}
                                />
                            )}
                        </div>
                        <p className="mt-3 text-sm tabular-nums">
                            <span className="text-lg font-bold">
                                {formatQty(r.info.value, r.collected)}
                            </span>
                            <span className="text-muted-foreground">
                                {' '}
                                {t('of :planned planned', {
                                    planned: formatQty(r.info.value, r.planned),
                                })}
                            </span>
                        </p>
                        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
                            <span
                                className={cn(
                                    'block h-full rounded-full',
                                    r.info.dot,
                                )}
                                style={{ width: `${share}%` }}
                            />
                        </span>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                            <span>
                                {r.waiting > 0
                                    ? t(':quantity still to collect', {
                                          quantity: formatQty(
                                              r.info.value,
                                              r.waiting,
                                          ),
                                      })
                                    : t('All collected')}
                            </span>
                            {r.difference < 0 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onBuyRest(r.info.value, -r.difference)
                                    }
                                    className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
                                >
                                    <Plus
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    {t('Buy the shortfall')}
                                </button>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function CollectedRow({
    item,
    onCorrect,
    onBuyRest,
}: {
    item: Pickup;
    onCorrect: () => void;
    onBuyRest: (type: PoultryType, quantity: number) => void;
}) {
    const difference = collectedDifference(item) ?? 0;
    const type = item.poultry_type;
    const toPay = (item.collected_quantity ?? 0) * (item.rate ?? 0);

    return (
        <li
            className={cn(
                'grid grid-cols-2 gap-x-4 gap-y-2 px-5 py-4 sm:px-6',
                COLUMNS,
            )}
        >
            {/* Vendor, who entered it and when */}
            <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
                <VendorAvatar name={item.vendor.name} className="size-9" />
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-bold">
                        <span
                            className={cn(
                                'size-2 shrink-0 rounded-full',
                                POULTRY[type].dot,
                            )}
                            aria-hidden="true"
                        />
                        <span className="truncate">{item.vendor.name}</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                        {[
                            item.collected_by ?? item.trip?.driver.name ?? null,
                            item.collected_at && formatTime(item.collected_at),
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                </div>
            </div>

            <Cell label={t('Planned')}>
                <span className="text-muted-foreground">
                    {formatQty(type, item.quantity)}
                </span>
            </Cell>

            <Cell label={t('Collected')}>
                <span className="font-bold">
                    {formatQty(type, item.collected_quantity)}
                </span>
            </Cell>

            <div className="flex items-center">
                <QuantityDifference type={type} difference={difference} />
            </div>

            <Cell label={t('To pay')}>
                <span className="font-bold">
                    {formatRupees(Math.round(toPay))}
                </span>
                {difference !== 0 && (
                    <span className="block text-xs text-muted-foreground line-through">
                        {formatRupees(Math.round(item.estimated_amount))}
                    </span>
                )}
            </Cell>

            <div className="col-span-2 flex items-center justify-end gap-1 md:col-span-1">
                {difference < 0 && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onBuyRest(type, -difference)}
                        className="h-9 rounded-lg px-2.5 font-semibold text-primary"
                        title={t(
                            'Buy the missing :quantity from another vendor',
                            {
                                quantity: formatQty(type, -difference),
                            },
                        )}
                    >
                        <Plus />
                        {t('Buy rest')}
                    </Button>
                )}
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={onCorrect}
                    className="h-9 rounded-lg px-2.5 font-semibold text-muted-foreground"
                >
                    <PencilLine />
                    {t('Correct')}
                </Button>
            </div>
        </li>
    );
}

/** A number right-aligned on wide screens, with its label shown on phones. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0 text-sm tabular-nums md:text-end">
            <span className="block text-[11px] font-bold tracking-wider text-muted-foreground uppercase md:hidden">
                {label}
            </span>
            {children}
        </div>
    );
}
