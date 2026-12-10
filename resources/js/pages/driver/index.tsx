import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    CalendarCheck,
    PartyPopper,
    RefreshCw,
    Truck,
    Undo2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import DriverController from '@/actions/App/Http/Controllers/DriverController';
import {
    EmptyState,
    Field,
    FormDialog,
    QuantityInput,
    TypeBadge,
    TypePicker,
} from '@/components/app';
import { DeliveryCard, DeliveryDone } from '@/components/driver/delivery-card';
import { PickupCard } from '@/components/driver/pickup-card';
import { TaskHeader } from '@/components/driver/task-header';
import type { TaskSummary } from '@/components/driver/task-header';
import { DeliverDialog } from '@/components/orders/deliver-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDayLong } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQtyLong } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as driverIndex } from '@/routes/driver';
import type { Order, Pickup, Trip } from '@/types/app';

type Props = {
    date: string;
    trip: Trip | null;
    pickups: Pickup[];
    deliveries: Order[];
    summary: TaskSummary | null;
};

const OPEN = ['needs_confirmation', 'pending', 'collected', 'in_transit'];
const isOpen = (order: Order) => OPEN.includes(order.status);

const FAIL_REASONS = [
    'Shop was closed',
    'Customer said no',
    'Could not find the place',
    'Not enough stock',
];

export default function DriverTasks({
    date,
    trip,
    pickups,
    deliveries,
    summary,
}: Props) {
    const { can } = usePage().props.auth;
    const [collecting, setCollecting] = useState<Pickup | null>(null);
    const [delivering, setDelivering] = useState<Order | null>(null);
    const [failing, setFailing] = useState<Order | null>(null);
    const [returning, setReturning] = useState(false);

    if (trip === null || summary === null) {
        return (
            <Shell>
                <EmptyState
                    icon={Truck}
                    title={t('No vehicle given to you today')}
                    description={
                        <span className="text-base">
                            {t('Ask the office.')}
                            <span className="mt-1 block text-sm">
                                {formatDayLong(date)}
                            </span>
                        </span>
                    }
                    action={
                        <div className="grid gap-2">
                            <Button
                                onClick={() => router.reload()}
                                className="h-14 rounded-xl px-6 text-lg font-bold"
                            >
                                <RefreshCw className="size-5" />
                                {t('Check again')}
                            </Button>
                            {can.operations && (
                                <Button
                                    variant="outline"
                                    asChild
                                    className="h-12 rounded-xl px-5 text-base font-semibold"
                                >
                                    <Link href={assignmentsIndex()}>
                                        <CalendarCheck />
                                        {t("Today's drivers")}
                                    </Link>
                                </Button>
                            )}
                        </div>
                    }
                    className="bg-card py-14"
                />
            </Shell>
        );
    }

    const todo = deliveries.filter(isOpen);
    const finished = deliveries.filter((order) => !isOpen(order));
    const total = summary.pickups_total + summary.deliveries_total;
    const allDone =
        total > 0 && summary.pickups_done + summary.deliveries_done === total;

    return (
        <Shell>
            <TaskHeader trip={trip} date={date} summary={summary} />

            {allDone && (
                <p className="flex items-center gap-3 rounded-2xl bg-status-good/12 px-4 py-4 text-lg font-bold text-status-good-text">
                    <PartyPopper
                        className="size-7 shrink-0"
                        aria-hidden="true"
                    />
                    {t('All done for today. Well done!')}
                </p>
            )}

            <Step
                number={1}
                title={t('Collect from vendors')}
                done={summary.pickups_done}
                total={summary.pickups_total}
            >
                {pickups.length === 0 ? (
                    <Nothing>{t('Nothing to collect yet.')}</Nothing>
                ) : (
                    pickups.map((pickup) => (
                        <PickupCard
                            key={pickup.id}
                            pickup={pickup}
                            onCollect={() => setCollecting(pickup)}
                        />
                    ))
                )}
            </Step>

            <Step
                number={2}
                title={t('Deliver to customers')}
                done={summary.deliveries_done}
                total={summary.deliveries_total}
            >
                {deliveries.length === 0 ? (
                    <Nothing>{t('No deliveries yet.')}</Nothing>
                ) : (
                    <>
                        {todo.map((order) => (
                            <DeliveryCard
                                key={order.id}
                                order={order}
                                onDeliver={() => setDelivering(order)}
                                onFail={() => setFailing(order)}
                            />
                        ))}
                        {finished.map((order) => (
                            <DeliveryDone key={order.id} order={order} />
                        ))}
                    </>
                )}
            </Step>

            <Step number={3} title={t('Bring back unsold stock')}>
                <div className="grid gap-3 rounded-2xl border bg-card p-4">
                    <p className="text-base text-muted-foreground">
                        {t(
                            'Anything left in the vehicle? Give it back to the warehouse.',
                        )}
                    </p>
                    <Button
                        variant="outline"
                        onClick={() => setReturning(true)}
                        className="h-14 w-full rounded-xl text-lg font-bold"
                    >
                        <Undo2 className="size-6" />
                        {t('Bring back stock')}
                    </Button>
                </div>
            </Step>

            {/* Collected from a vendor */}
            <FormDialog
                open={collecting !== null}
                onOpenChange={(open) => !open && setCollecting(null)}
                title={t('How much did you collect?')}
                description={collecting?.vendor.name ?? ''}
                action={
                    collecting
                        ? DriverController.collect.form(collecting.id)
                        : null
                }
                submitLabel={t('Save')}
                formKey={collecting?.id}
            >
                {(errors) =>
                    collecting && (
                        <>
                            <input
                                type="hidden"
                                name="poultry_type"
                                value={collecting.poultry_type}
                            />
                            <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
                                <TypeBadge type={collecting.poultry_type} />
                                {t('Planned: :quantity', {
                                    quantity: formatQtyLong(
                                        collecting.poultry_type,
                                        collecting.quantity,
                                    ),
                                })}
                            </p>
                            <Field
                                label={t('Collected')}
                                htmlFor="collect-quantity"
                                error={errors.quantity ?? errors.unit}
                            >
                                <QuantityInput
                                    id="collect-quantity"
                                    type={collecting.poultry_type}
                                    defaultValue={collecting.quantity}
                                    autoFocus
                                />
                            </Field>
                        </>
                    )
                }
            </FormDialog>

            {/* Delivered to a customer */}
            <DeliverDialog
                order={delivering}
                onClose={() => setDelivering(null)}
                action={(id) => DriverController.deliver.form(id)}
            />

            {/* Could not deliver */}
            <FormDialog
                open={failing !== null}
                onOpenChange={(open) => !open && setFailing(null)}
                title={t('Not delivered')}
                description={failing?.customer?.name ?? ''}
                action={failing ? DriverController.fail.form(failing.id) : null}
                submitLabel={t('Save')}
                destructive
                formKey={failing?.id}
            >
                {(errors) => <FailFields error={errors.reason} />}
            </FormDialog>

            {/* Unsold stock back to the warehouse */}
            <FormDialog
                open={returning}
                onOpenChange={setReturning}
                title={t('Bring back stock')}
                description={t('What is left in the vehicle?')}
                action={DriverController.storeReturn.form()}
                submitLabel={t('Save')}
            >
                {(errors) => <ReturnFields errors={errors} />}
            </FormDialog>
        </Shell>
    );
}

/** Phone-sized single column. */
function Shell({ children }: { children: ReactNode }) {
    return (
        <>
            <Head title={t('My tasks')} />
            <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-4 pb-10 md:p-6">
                {children}
            </div>
        </>
    );
}

function Step({
    number,
    title,
    done,
    total,
    children,
}: {
    number: number;
    title: string;
    done?: number;
    total?: number;
    children: ReactNode;
}) {
    const complete = total !== undefined && total > 0 && done === total;

    return (
        <section className="grid gap-3">
            <h2 className="flex items-center gap-3 text-xl font-bold">
                <span
                    className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-full text-lg text-white',
                        complete ? 'bg-status-good' : 'bg-brand-orange',
                    )}
                >
                    {number}
                </span>
                <span className="min-w-0 flex-1">{title}</span>
                {total !== undefined && total > 0 && (
                    <span
                        dir="ltr"
                        className="text-lg text-muted-foreground tabular-nums"
                    >
                        {done} / {total}
                    </span>
                )}
            </h2>
            {children}
        </section>
    );
}

function Nothing({ children }: { children: ReactNode }) {
    return (
        <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-base font-semibold text-muted-foreground">
            {children}
        </p>
    );
}

/** Reason for a failed delivery: tap a common one or type it. */
function FailFields({ error }: { error?: string }) {
    const [reason, setReason] = useState('');

    return (
        <Field label={t('What happened?')} htmlFor="fail-reason" error={error}>
            <div className="grid grid-cols-2 gap-2">
                {FAIL_REASONS.map((option) => (
                    <button
                        key={option}
                        type="button"
                        onClick={() => setReason(option)}
                        aria-pressed={reason === option}
                        className={cn(
                            'min-h-14 rounded-xl border-2 px-3 py-2 text-base font-bold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                            reason === option
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-card hover:bg-muted',
                        )}
                    >
                        {t(option)}
                    </button>
                ))}
            </div>
            <Textarea
                id="fail-reason"
                name="reason"
                required
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('Or write it here')}
                className="text-base"
            />
        </Field>
    );
}

function ReturnFields({ errors }: { errors: Record<string, string> }) {
    const [type, setType] = useState<PoultryType>('broiler');

    return (
        <>
            <Field label={t('What is it?')} error={errors.poultry_type}>
                <TypePicker
                    name="poultry_type"
                    value={type}
                    onChange={setType}
                />
            </Field>
            <Field
                label={t('How much?')}
                htmlFor="return-quantity"
                error={errors.quantity ?? errors.unit}
            >
                <QuantityInput id="return-quantity" type={type} />
            </Field>
            <Field
                label={t('Note')}
                htmlFor="return-note"
                error={errors.note}
                optional
            >
                <Input
                    id="return-note"
                    name="note"
                    maxLength={500}
                    className="h-12 text-base"
                />
            </Field>
        </>
    );
}

DriverTasks.layout = {
    breadcrumbs: [{ title: t('My tasks'), href: driverIndex() }],
};
