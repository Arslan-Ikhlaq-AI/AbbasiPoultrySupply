import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    ClipboardList,
    MapPin,
    MoreHorizontal,
    PackageCheck,
    Pencil,
    Smartphone,
    Trash2,
    Truck,
    Undo2,
    UserRound,
    UsersRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { Pill, PostButton } from '@/components/app';
import {
    FinishGuaranteeButton,
    GuaranteePill,
    guaranteeText,
} from '@/components/purchasing/guarantee';
import { StepNote } from '@/components/purchasing/plan-step';
import {
    collectedDifference,
    QuantityDifference,
} from '@/components/purchasing/quantity-difference';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { farmText, formatQty, formatQtyLong, POULTRY } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Pickup, Trip } from '@/types/app';

type Actions = {
    onEdit: (item: Pickup) => void;
    onRemove: (item: Pickup) => void;
};

const post = (url: string, data: Record<string, number | null> = {}) =>
    router.post(url, data, { preserveScroll: true });

/** Who we buy from and how much: the left side of every pickup card. */
function PickupWhat({ item }: { item: Pickup }) {
    const info = POULTRY[item.poultry_type];
    const Icon = info.icon;
    const farm = farmText(item.farm);

    return (
        <div className="flex min-w-0 flex-1 items-center gap-3">
            <VendorAvatar
                name={item.vendor.name}
                className="size-12 text-base"
            />
            <div className="min-w-0">
                <p className="text-lg leading-tight font-bold break-words">
                    {item.vendor.name}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-base font-bold tabular-nums">
                    <span
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm',
                            info.chip,
                        )}
                    >
                        <Icon className="size-4" aria-hidden="true" />
                        {info.label}
                    </span>
                    {formatQtyLong(item.poultry_type, item.quantity)}
                    {item.on_guarantee && <GuaranteePill />}
                </p>
                {farm && (
                    <p className="mt-1 flex min-w-0 items-center gap-1 text-xs font-medium text-muted-foreground">
                        <MapPin
                            className="size-3.5 shrink-0 text-brand-orange"
                            aria-hidden="true"
                        />
                        <span className="truncate">{farm}</span>
                    </p>
                )}
            </div>
        </div>
    );
}

/** The "⋯" of a pickup: the things that are rarely needed. */
function PickupMenu({ item, children }: { item: Pickup; children: ReactNode }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="outline"
                    size="icon"
                    aria-label={t('More actions for :name', {
                        name: item.vendor.name,
                    })}
                    className="size-12 shrink-0 rounded-xl text-muted-foreground"
                >
                    <MoreHorizontal className="size-5" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                className="min-w-60 [&_[role=menuitem]]:py-2.5 [&_[role=menuitem]]:text-base"
            >
                {children}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** A pickup with no rate cannot go to a phone: say so, with the way to fix it. */
function NeedsRate({
    item,
    onEdit,
}: {
    item: Pickup;
    onEdit: Actions['onEdit'];
}) {
    return (
        <Button
            variant="outline"
            onClick={() => onEdit(item)}
            className="h-12 rounded-xl border-status-warning/60 bg-status-warning/15 px-4 text-base font-bold text-status-warning-text hover:bg-status-warning/25"
        >
            <AlertTriangle />
            {t('Enter rate')}
        </Button>
    );
}

/**
 * Step 2 of the plan: give each pickup to a driver. Every running trip of the
 * day is one big button with the driver's name; pressing it gives the pickup
 * to that driver, and it shows on their phone at once.
 */
export function PlanGive({
    items,
    trips,
    onChoose,
    onEdit,
    onRemove,
}: Actions & {
    /** Every pickup of the plan. */
    items: Pickup[];
    /** The trips going on the day of the plan. */
    trips: Trip[];
    /** Open "Give to driver or trip" (another driver, a new trip) for these pickups. */
    onChoose: (ids: number[]) => void;
}) {
    const active = items.filter((i) => i.status !== 'cancelled');
    const waiting = active.filter(
        (i) => i.status === 'pending' && i.trip === null,
    );
    const running = trips.filter((trip) => !trip.ended_at);

    if (active.length === 0) {
        return (
            <StepNote tone="muted" icon={ClipboardList}>
                {t('Nothing to give yet. First add a vendor in step 1.')}
            </StepNote>
        );
    }

    if (waiting.length === 0) {
        return (
            <StepNote tone="good" icon={CheckCircle2}>
                {t('Every pickup has a driver.')}
            </StepNote>
        );
    }

    return (
        <>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
                {waiting.map((item) => (
                    <li
                        key={item.id}
                        className="rounded-2xl border-2 border-brand-orange/40 bg-card p-3 sm:p-4"
                    >
                        <div className="flex items-center gap-2">
                            <PickupWhat item={item} />
                            {item.rate === null && (
                                <NeedsRate item={item} onEdit={onEdit} />
                            )}
                            <PickupMenu item={item}>
                                <DropdownMenuItem onSelect={() => onEdit(item)}>
                                    <Pencil />
                                    {t('Change quantity or rate')}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onSelect={() => onRemove(item)}
                                    variant="destructive"
                                >
                                    <Trash2 />
                                    {t('Remove from plan')}
                                </DropdownMenuItem>
                            </PickupMenu>
                        </div>

                        <p className="mt-3 flex items-center gap-2 text-sm font-bold text-muted-foreground">
                            <UserRound className="size-4" aria-hidden="true" />
                            {t('Who collects it?')}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {running.map((trip) => (
                                <PostButton
                                    key={trip.id}
                                    action={PurchasePlanController.assignItem.form(
                                        item.id,
                                    )}
                                    data={{ trip_id: trip.id }}
                                    className="h-14 min-w-40 flex-1 justify-start rounded-xl px-4 text-start sm:flex-none"
                                >
                                    <Truck className="size-5" />
                                    <span className="min-w-0">
                                        <span className="block truncate text-base leading-tight font-bold">
                                            {trip.driver.name}
                                        </span>
                                        <span className="block text-xs font-medium opacity-80">
                                            {trip.vehicle.plate_number}
                                        </span>
                                    </span>
                                </PostButton>
                            ))}
                            <Button
                                variant="outline"
                                onClick={() => onChoose([item.id])}
                                className="h-14 rounded-xl px-4 text-base font-bold"
                            >
                                <UsersRound className="size-5" />
                                {running.length === 0
                                    ? t('Choose driver')
                                    : t('Other driver')}
                            </Button>
                        </div>
                    </li>
                ))}
            </ul>

            {waiting.length > 1 && (
                <Button
                    variant="outline"
                    onClick={() => onChoose(waiting.map((i) => i.id))}
                    className="h-12 justify-self-start rounded-xl px-5 text-base font-bold"
                >
                    <UsersRound />
                    {t('Give all :count to one driver', {
                        count: waiting.length,
                    })}
                </Button>
            )}
        </>
    );
}

/**
 * Step 3 of the plan: collect. Every pickup that has a driver waits here with
 * one green button, "Collected"; the driver presses the same on the phone.
 * Collected pickups stay in the list in green, with what was really picked up.
 */
export function PlanCollect({
    items,
    onCollect,
    onGuarantee,
    onEdit,
    onRemove,
}: Actions & {
    /** Every pickup of the plan. */
    items: Pickup[];
    /** Open "Collected from vendor" for a pickup (also to correct it). */
    onCollect: (item: Pickup) => void;
    /** Open "Finish the guarantee" for a pickup taken on guarantee (also to correct it). */
    onGuarantee: (item: Pickup) => void;
}) {
    const active = items.filter((i) => i.status !== 'cancelled');
    const out = active.filter((i) => i.status === 'pending' && i.trip !== null);
    const collected = active.filter((i) => i.status === 'collected');
    const toPay = collected.reduce(
        (sum, i) => sum + i.payable_quantity * (i.rate ?? 0),
        0,
    );

    if (out.length + collected.length === 0) {
        return (
            <StepNote tone="muted" icon={ClipboardList}>
                {active.length === 0
                    ? t('Nothing to collect yet. First add a vendor in step 1.')
                    : t(
                          'Nothing to collect yet. First give the pickups to a driver in step 2.',
                      )}
            </StepNote>
        );
    }

    return (
        <>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
                {out.map((item) => (
                    <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-x-2 gap-y-3 rounded-2xl border-2 bg-card p-3 sm:p-4"
                    >
                        <PickupWhat item={item} />
                        <div className="flex flex-wrap items-center gap-2">
                            <Pill tone="muted" icon={Truck} className="text-sm">
                                {item.trip?.driver.name}
                            </Pill>
                            {item.sent_at && (
                                <Pill
                                    tone="info"
                                    icon={Smartphone}
                                    className="text-sm"
                                >
                                    {t("On driver's phone")}
                                </Pill>
                            )}
                        </div>
                        <div className="flex w-full items-center gap-2 sm:w-auto">
                            {item.rate === null ? (
                                <NeedsRate item={item} onEdit={onEdit} />
                            ) : (
                                <Button
                                    onClick={() => onCollect(item)}
                                    className="h-14 flex-1 rounded-xl bg-status-good px-5 text-base font-bold text-white hover:bg-status-good/90 sm:flex-none"
                                >
                                    <PackageCheck className="size-5" />
                                    {t('Collected')}
                                </Button>
                            )}
                            <PickupMenu item={item}>
                                <DropdownMenuItem onSelect={() => onEdit(item)}>
                                    <Pencil />
                                    {t('Change quantity or rate')}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onSelect={() =>
                                        post(
                                            PurchasePlanController.assignItem.form(
                                                item.id,
                                            ).action,
                                            { trip_id: null },
                                        )
                                    }
                                >
                                    <Undo2 />
                                    {t('Take back from driver')}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onSelect={() => onRemove(item)}
                                    variant="destructive"
                                >
                                    <Trash2 />
                                    {t('Remove from plan')}
                                </DropdownMenuItem>
                            </PickupMenu>
                        </div>
                    </li>
                ))}

                {collected.map((item) => {
                    const difference = collectedDifference(item);
                    const open = item.guarantee?.finished === false;

                    return (
                        <li
                            key={item.id}
                            className={cn(
                                'flex flex-wrap items-center gap-x-2 gap-y-3 rounded-2xl border-2 p-3 sm:p-4',
                                open
                                    ? 'border-brand-orange/50 bg-brand-orange/[0.05]'
                                    : 'border-status-good/40 bg-status-good/[0.05]',
                            )}
                        >
                            <PickupWhat item={item} />
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-status-good px-3 py-1 text-sm font-bold text-white tabular-nums">
                                    <PackageCheck
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    {t('Got :quantity', {
                                        quantity: formatQty(
                                            item.poultry_type,
                                            item.collected_quantity,
                                        ),
                                    })}
                                </span>
                                {difference !== null && difference !== 0 && (
                                    <QuantityDifference
                                        type={item.poultry_type}
                                        difference={difference}
                                    />
                                )}
                                {item.trip && (
                                    <Pill
                                        tone="muted"
                                        icon={Truck}
                                        className="text-sm"
                                    >
                                        {item.trip.driver.name}
                                    </Pill>
                                )}
                            </div>
                            <div className="flex w-full items-center gap-2 sm:w-auto">
                                {open ? (
                                    <FinishGuaranteeButton
                                        onClick={() => onGuarantee(item)}
                                        className="flex-1 sm:flex-none"
                                    />
                                ) : (
                                    <span className="flex-1 text-lg font-bold tabular-nums sm:flex-none">
                                        {formatRupees(
                                            Math.round(
                                                item.payable_quantity *
                                                    (item.rate ?? 0),
                                            ),
                                        )}
                                    </span>
                                )}
                                <PickupMenu item={item}>
                                    {item.guarantee?.finished && (
                                        <DropdownMenuItem
                                            onSelect={() => onGuarantee(item)}
                                        >
                                            <Pencil />
                                            {t('Correct the guarantee')}
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                        onSelect={() => onCollect(item)}
                                    >
                                        <Pencil />
                                        {t('Correct collected amount')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                        onSelect={() =>
                                            post(
                                                PurchasePlanController.undoCollect.form(
                                                    item.id,
                                                ).action,
                                            )
                                        }
                                    >
                                        <Undo2 />
                                        {t('Undo collection')}
                                    </DropdownMenuItem>
                                </PickupMenu>
                            </div>
                            {item.guarantee && (
                                <p className="w-full text-sm font-semibold text-muted-foreground tabular-nums">
                                    {open
                                        ? t(
                                              'Nothing to pay the vendor yet. When the selling is done, press “Finish guarantee”.',
                                          )
                                        : guaranteeText(item)}
                                </p>
                            )}
                        </li>
                    );
                })}
            </ul>

            {collected.length > 0 && (
                <p className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3 text-base font-semibold">
                    <span>
                        {t(':collected of :count collected', {
                            collected: collected.length,
                            count: active.length,
                        })}
                    </span>
                    <span className="text-muted-foreground">
                        {t('To pay the vendors')}{' '}
                        <span className="text-xl font-bold text-foreground tabular-nums">
                            {formatRupees(Math.round(toPay))}
                        </span>
                    </span>
                </p>
            )}
        </>
    );
}
