import { Link } from '@inertiajs/react';
import { Plus, TrendingDown } from 'lucide-react';
import { useState } from 'react';
import { DateStepper, EmptyState, Page } from '@/components/app';
import {
    CollectDialog,
    EditDialog,
    RemoveDialog,
} from '@/components/purchasing/pickup-dialogs';
import { PickupCollection } from '@/components/purchasing/pickup-collection';
import { PickupList } from '@/components/purchasing/pickup-list';
import { PlanAddDialog } from '@/components/purchasing/plan-add-dialog';
import type { PlanNeed } from '@/components/purchasing/plan-add-dialog';
import { PlanAssignDialog } from '@/components/purchasing/plan-assign-dialog';
import { PlanNeeds } from '@/components/purchasing/plan-needs';
import { PlanOverview } from '@/components/purchasing/plan-overview';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
import { index as ratesIndex } from '@/routes/rates';
import type {
    DateNavProps,
    Pickup,
    PurchasePlan as Plan,
    Rate,
    FleetDriver,
    FleetVehicle,
    Trip,
    VendorOption,
} from '@/types/app';

type Props = DateNavProps & {
    plan: Plan;
    /** The day's vendor rates for every type, cheapest first. */
    rates: Rate[];
    vendors: VendorOption[];
    /** The trips going on this day (made on it or before, delivering on it or later). */
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    needs: PlanNeed[];
    estimatedCost: number;
};

/**
 * The day's purchase plan, top to bottom:
 *   1. the plan card (status, steps, figures, the next button) beside "what we need";
 *   2. the pickups, with filters, as a list or grouped by driver;
 *   3. collected vs planned: what the drivers really picked up.
 */
export default function PurchasePlan({
    plan,
    rates,
    vendors,
    trips,
    drivers,
    vehicles,
    needs,
    estimatedCost,
    ...nav
}: Props) {
    const { date } = nav;
    const [adding, setAdding] = useState<{
        open: boolean;
        /** Changes on every opening so the pop-up starts empty. */
        turn: number;
        rateId: number | null;
        type: PoultryType | null;
        quantity: number | null;
    }>({ open: false, turn: 0, rateId: null, type: null, quantity: null });
    const [assigning, setAssigning] = useState<{
        open: boolean;
        turn: number;
        ids: number[];
    }>({ open: false, turn: 0, ids: [] });
    const [collecting, setCollecting] = useState<Pickup | null>(null);
    const [editing, setEditing] = useState<Pickup | null>(null);
    const [removing, setRemoving] = useState<Pickup | null>(null);

    const items = plan.items;
    const active = items.filter((i) => i.status !== 'cancelled');

    // Ticked on the rates page but not in the plan yet.
    const suggestions = rates.filter(
        (r) =>
            r.is_selected &&
            !active.some(
                (i) =>
                    i.vendor.id === r.vendor.id &&
                    i.poultry_type === r.poultry_type,
            ),
    );

    const openAdd = (
        options: {
            rateId?: number;
            type?: PoultryType;
            quantity?: number;
        } = {},
    ) =>
        setAdding((a) => ({
            open: true,
            turn: a.turn + 1,
            rateId: options.rateId ?? null,
            type: options.type ?? null,
            quantity: options.quantity ?? null,
        }));

    const openAssign = (ids: number[]) =>
        setAssigning((a) => ({ open: true, turn: a.turn + 1, ids }));

    const unassignedIds = items
        .filter((i) => i.status === 'pending' && i.trip === null)
        .map((i) => i.id);

    const nothingYet = rates.length === 0 && items.length === 0;

    return (
        <Page
            eyebrow={t('Buy')}
            title={t('Purchase plan')}
            description={t(
                'Pick vendors, confirm the plan, and send the pickups to the drivers.',
            )}
            actions={
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <DateStepper
                        {...nav}
                        href={(d) =>
                            purchasePlanIndex.url({ query: { date: d } })
                        }
                        className="flex-1 sm:flex-none"
                    />
                    <Button
                        onClick={() => openAdd()}
                        className="h-11 rounded-xl px-5 font-bold shadow-md shadow-primary/20"
                    >
                        <Plus />
                        {t('Add vendor')}
                    </Button>
                </div>
            }
        >
            {nothingYet ? (
                <EmptyState
                    icon={TrendingDown}
                    title={t('No vendor rates for this day yet')}
                    description={t(
                        'First save the rates from your vendors. Then come back here to plan the purchase.',
                    )}
                    action={
                        <div className="flex flex-wrap justify-center gap-2">
                            <Button
                                asChild
                                className="h-11 rounded-xl px-5 font-bold"
                            >
                                <Link
                                    href={ratesIndex.url({ query: { date } })}
                                >
                                    <TrendingDown />
                                    {t('Go to vendor rates')}
                                </Link>
                            </Button>
                            {vendors.length > 0 && (
                                <Button
                                    variant="outline"
                                    onClick={() => openAdd()}
                                    className="h-11 rounded-xl px-5 font-semibold"
                                >
                                    <Plus />
                                    {t('Add vendor without a rate')}
                                </Button>
                            )}
                        </div>
                    }
                    className="border-2 bg-card py-16"
                />
            ) : (
                <>
                    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
                        <PlanOverview
                            plan={plan}
                            items={items}
                            estimatedCost={estimatedCost}
                            onAdd={() => openAdd()}
                            onAssign={() => openAssign(unassignedIds)}
                        />
                        <PlanNeeds
                            planId={plan.id}
                            needs={needs}
                            onBuy={(type) => openAdd({ type })}
                        />
                    </div>

                    <PickupList
                        items={items}
                        trips={trips}
                        date={date}
                        planSent={plan.sent_at !== null}
                        suggestions={suggestions}
                        onAdd={() => openAdd()}
                        onAddRate={(rateId) => openAdd({ rateId })}
                        onCollect={setCollecting}
                        onEdit={setEditing}
                        onRemove={setRemoving}
                        onAssign={openAssign}
                    />

                    <PickupCollection
                        items={items}
                        onCorrect={setCollecting}
                        onBuyRest={(type, quantity) =>
                            openAdd({ type, quantity })
                        }
                    />
                </>
            )}

            <PlanAddDialog
                key={`add-${adding.turn}`}
                open={adding.open}
                onOpenChange={(open) => setAdding((a) => ({ ...a, open }))}
                date={date}
                rates={rates}
                vendors={vendors}
                trips={trips}
                needs={needs}
                items={items}
                initialRateId={adding.rateId}
                initialType={adding.type}
                initialQuantity={adding.quantity}
            />

            <PlanAssignDialog
                key={`assign-${assigning.turn}`}
                open={assigning.open}
                onOpenChange={(open) => setAssigning((a) => ({ ...a, open }))}
                planId={plan.id}
                trips={trips}
                drivers={drivers}
                vehicles={vehicles}
                date={date}
                today={nav.today}
                items={items}
                pickups={items.filter((i) => assigning.ids.includes(i.id))}
            />

            <CollectDialog
                item={collecting}
                onClose={() => setCollecting(null)}
            />
            <EditDialog item={editing} onClose={() => setEditing(null)} />
            <RemoveDialog item={removing} onClose={() => setRemoving(null)} />
        </Page>
    );
}

PurchasePlan.layout = {
    breadcrumbs: [{ title: t('Purchase plan'), href: purchasePlanIndex() }],
};
