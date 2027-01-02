import { PackageCheck, ShoppingCart, Truck, Wand2 } from 'lucide-react';
import { useState } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { DateStepper, Page, PostButton } from '@/components/app';
import {
    CollectDialog,
    EditDialog,
    RemoveDialog,
} from '@/components/purchasing/pickup-dialogs';
import { GuaranteeDialog } from '@/components/purchasing/guarantee';
import {
    PlanAddDialog,
    stillNeeded,
} from '@/components/purchasing/plan-add-dialog';
import type { PlanNeed } from '@/components/purchasing/plan-add-dialog';
import { PlanAssignDialog } from '@/components/purchasing/plan-assign-dialog';
import { PlanBuy } from '@/components/purchasing/plan-buy';
import { PlanOrders } from '@/components/purchasing/plan-orders';
import { PlanCollect, PlanGive } from '@/components/purchasing/plan-pickups';
import { StepSection, StepStrip } from '@/components/purchasing/plan-step';
import type { PlanStep, StepState } from '@/components/purchasing/plan-step';
import { DayPdfs } from '@/components/reports/day-pdfs';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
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
 * The day's purchase plan, made to be read without many words:
 *   - on top, what the customers ordered and how much is still to buy;
 *   - then three steps, top to bottom: 1 buy from vendors, 2 give each
 *     pickup to a driver, 3 collect.
 * The step to do next is orange, a finished one is green.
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
        type: PoultryType | null;
    }>({ open: false, turn: 0, type: null });
    const [assigning, setAssigning] = useState<{
        open: boolean;
        turn: number;
        ids: number[];
    }>({ open: false, turn: 0, ids: [] });
    const [collecting, setCollecting] = useState<Pickup | null>(null);
    const [editing, setEditing] = useState<Pickup | null>(null);
    const [finishing, setFinishing] = useState<Pickup | null>(null);
    const [removing, setRemoving] = useState<Pickup | null>(null);

    const items = plan.items;
    const active = items.filter((i) => i.status !== 'cancelled');
    const pending = active.filter((i) => i.status === 'pending');
    const noDriver = pending.filter((i) => i.trip === null);
    const collected = active.filter((i) => i.status === 'collected');
    // Taken on guarantee, and what to pay the vendor is not known yet.
    const guarantees = active.filter((i) => i.guarantee?.finished === false);
    const short = needs.some((need) => stillNeeded(need) > 0);
    // A type that is short and has a vendor rate: the plan can fill itself.
    const canFill = needs.some(
        (need) =>
            stillNeeded(need) > 0 &&
            rates.some((r) => r.poultry_type === need.poultry_type),
    );

    const openAdd = (type?: PoultryType) =>
        setAdding((a) => ({
            open: true,
            turn: a.turn + 1,
            type: type ?? null,
        }));

    const openAssign = (ids: number[]) =>
        setAssigning((a) => ({ open: true, turn: a.turn + 1, ids }));

    // Each step is done, or not; the first one that is not done is the one to do now.
    // With nothing to buy and nothing in the plan, no step is waiting.
    const ordered = needs.some((need) => need.ordered > 0);
    const idle = active.length === 0 && !short;
    const done = [
        !short && (active.length > 0 || ordered),
        active.length > 0 && noDriver.length === 0,
        active.length > 0 && pending.length === 0 && guarantees.length === 0,
    ];
    const now = idle ? -1 : done.indexOf(false);
    const state = (i: number): StepState =>
        done[i] ? 'done' : i === now ? 'now' : 'later';

    const steps: PlanStep[] = [
        {
            number: 1,
            title: t('Buy'),
            icon: ShoppingCart,
            state: state(0),
            hint: idle
                ? t('Nothing to buy')
                : active.length === 0
                  ? t('Choose vendors')
                  : active.length === 1
                    ? t('1 in the plan')
                    : t(':count in the plan', { count: active.length }),
        },
        {
            number: 2,
            title: t('Give to driver'),
            icon: Truck,
            state: state(1),
            hint:
                noDriver.length > 0
                    ? t(':count waiting', { count: noDriver.length })
                    : active.length > 0
                      ? t('Done')
                      : t('Who collects it'),
        },
        {
            number: 3,
            title: t('Collect'),
            icon: PackageCheck,
            state: state(2),
            hint:
                pending.length === 0 && guarantees.length > 0
                    ? t(':count guarantee to finish', {
                          count: guarantees.length,
                      })
                    : t(':collected of :count collected', {
                          collected: collected.length,
                          count: active.length,
                      }),
        },
    ];

    return (
        <Page
            eyebrow={t('Buy')}
            title={t('Purchase plan')}
            description={t(
                'Three steps: buy from vendors, give to a driver, collect.',
            )}
            actions={
                <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                    <DateStepper
                        {...nav}
                        href={(d) =>
                            purchasePlanIndex.url({ query: { date: d } })
                        }
                        className="w-full sm:w-auto"
                    />
                    <DayPdfs date={nav.date} className="w-full sm:w-auto" />
                </div>
            }
        >
            <PlanOrders
                planId={plan.id}
                needs={needs}
                estimatedCost={estimatedCost}
            />

            <StepStrip steps={steps} />

            <StepSection
                step={steps[0]}
                description={t('Press a vendor to add it to the plan.')}
                action={
                    canFill && (
                        <PostButton
                            action={PurchasePlanController.fill.form(plan.id)}
                            className="h-12 w-full rounded-xl px-5 text-base font-bold sm:w-auto"
                            title={t(
                                'Adds what is still needed from the cheapest vendor. You can change the numbers after.',
                            )}
                        >
                            <Wand2 />
                            {t('Fill the plan for me')}
                        </PostButton>
                    )
                }
            >
                <PlanBuy
                    date={date}
                    needs={needs}
                    rates={rates}
                    items={items}
                    onOther={openAdd}
                />
            </StepSection>

            <StepSection
                step={steps[1]}
                description={t(
                    "Press the driver's name. It shows on the driver's phone at once.",
                )}
            >
                <PlanGive
                    items={items}
                    trips={trips}
                    onChoose={openAssign}
                    onEdit={setEditing}
                    onRemove={setRemoving}
                />
            </StepSection>

            <StepSection
                step={steps[2]}
                description={t(
                    'Press “Collected” when the driver has picked it up.',
                )}
            >
                <PlanCollect
                    items={items}
                    onCollect={setCollecting}
                    onGuarantee={setFinishing}
                    onEdit={setEditing}
                    onRemove={setRemoving}
                />
            </StepSection>

            <PlanAddDialog
                key={`add-${adding.turn}`}
                open={adding.open}
                onOpenChange={(open) => setAdding((a) => ({ ...a, open }))}
                date={date}
                rates={rates}
                vendors={vendors}
                trips={trips.filter((trip) => !trip.ended_at)}
                needs={needs}
                items={items}
                initialType={adding.type}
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
            <GuaranteeDialog
                item={finishing}
                action={(id) => PurchasePlanController.finishGuarantee.form(id)}
                onClose={() => setFinishing(null)}
            />
            <EditDialog item={editing} onClose={() => setEditing(null)} />
            <RemoveDialog item={removing} onClose={() => setRemoving(null)} />
        </Page>
    );
}

PurchasePlan.layout = {
    breadcrumbs: [{ title: t('Purchase plan'), href: purchasePlanIndex() }],
};
