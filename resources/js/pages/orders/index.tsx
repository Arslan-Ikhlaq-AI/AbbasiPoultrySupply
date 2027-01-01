import { Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    Combine,
    CopyPlus,
    Ban,
    BadgePercent,
    Bird,
    CheckCircle2,
    ClipboardList,
    Clock,
    MoreHorizontal,
    Pencil,
    Plus,
    RotateCcw,
    Search,
    Smartphone,
    Split,
    TableProperties,
    Trash2,
    Truck,
    Undo2,
    UserRound,
    Wallet,
    X,
    XCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import {
    DateNav,
    EmptyState,
    Field,
    FormDialog,
    OrderStatusPill,
    Page,
    PaymentPill,
    Pill,
    PostButton,
    Segmented,
    TypeBadge,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { SourceMark } from '@/components/customers/customer-marks';
import { GiveTo, useGiveTo } from '@/components/fleet/give-to';
import { DeadBirdsDialog } from '@/components/orders/dead-birds-dialog';
import { DeliverDialog } from '@/components/orders/deliver-dialog';
import type { TripStock } from '@/components/orders/deliver-dialog';
import { BillDialog } from '@/components/orders/manual-bill';
import {
    SendRestDialog,
    SplitOrderDialog,
} from '@/components/orders/split-dialogs';
import { SplitNote, SplitPill } from '@/components/orders/split-note';
import { RateInput } from '@/components/purchasing/rate-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    formatBaseQty,
    formatQty,
    formatDeliveryQty,
    POULTRY,
    POULTRY_TYPES,
    formatTradeRate,
    rateSuffix,
    rateText,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { tripLabel } from '@/lib/trips';
import { cn } from '@/lib/utils';
import { create, edit, index as ordersIndex, quick } from '@/routes/orders';
import type {
    DateNavProps,
    DayRate,
    FleetDriver,
    FleetVehicle,
    Order,
    Trip,
} from '@/types/app';

type Props = DateNavProps & {
    orders: Order[];
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    /** What each trip still has on its vehicle. */
    onVehicle: TripStock[];
    sellingRates: Record<PoultryType, DayRate>;
    summary: {
        total: number;
        rate_pending: number;
        needs_confirmation: number;
        open: number;
        delivered: number;
        failed: number;
        billed: number;
        collected: number;
        outstanding: number;
        demand: Record<PoultryType, number>;
    };
};

type Filter = 'all' | 'open' | 'done' | 'check' | 'rate';

const OPEN = ['needs_confirmation', 'pending', 'collected', 'in_transit'];
const isOpen = (order: Order) => OPEN.includes(order.status);
const isDelivered = (order: Order) =>
    order.status === 'delivered' || order.status === 'partially_delivered';

/** Customer, items, driver, amount, status, actions: the same on every row. */
const COLUMNS =
    'lg:grid lg:grid-cols-[1.25rem_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1fr)_8.5rem_9.5rem_6.5rem] lg:items-center lg:gap-x-5';

export default function Orders({
    orders,
    trips,
    drivers,
    vehicles,
    onVehicle,
    sellingRates,
    summary,
    ...nav
}: Props) {
    const [filter, setFilter] = useState<Filter>('all');
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<number[]>([]);
    const [delivering, setDelivering] = useState<Order | null>(null);
    const [failing, setFailing] = useState<Order | null>(null);
    const [cancelling, setCancelling] = useState<Order | null>(null);
    const [deleting, setDeleting] = useState<Order | null>(null);
    const [fixingRates, setFixingRates] = useState<Order | null>(null);
    // The bill of this order is being typed by hand.
    const [billing, setBilling] = useState<Order | null>(null);
    // The customer called: some birds of this delivery were dead.
    const [deadBirds, setDeadBirds] = useState<Order | null>(null);
    // The orders being given to a driver: the ticked ones, or one from its row.
    const [assigning, setAssigning] = useState<Order[] | null>(null);
    // Part of this order goes with another driver, or what was missing on it.
    const [splitting, setSplitting] = useState<Order | null>(null);
    const [sendingRest, setSendingRest] = useState<Order | null>(null);
    const [rateType, setRateType] = useState<PoultryType | null>(null);

    const q = query.trim().toLowerCase();
    const visible = orders.filter((order) => {
        const matches =
            q === '' ||
            order.number.includes(q) ||
            (order.customer?.name ?? '').toLowerCase().includes(q) ||
            (order.customer?.area ?? '').toLowerCase().includes(q) ||
            (order.customer?.phone_display ?? '')
                .replace(/\D/g, '')
                .includes(q.replace(/\D/g, '') || '-');

        if (!matches) {
            return false;
        }

        switch (filter) {
            case 'open':
                return isOpen(order);
            case 'done':
                return isDelivered(order) || order.status === 'failed';
            case 'check':
                return order.status === 'needs_confirmation';
            case 'rate':
                return order.rate_pending;
            default:
                return true;
        }
    });

    // Only orders still to be delivered, on the day's own rate, can go to a driver.
    const selectable = visible
        .filter((o) => isOpen(o) && !o.rate_pending)
        .map((o) => o.id);
    const chosen = selected.filter((id) => selectable.includes(id));
    const allChosen =
        selectable.length > 0 && chosen.length === selectable.length;

    const toggle = (id: number) =>
        setSelected((ids) =>
            ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
        );

    const demand = POULTRY_TYPES.filter((p) => summary.demand[p.value] > 0)
        .map((p) => `${p.label} ${formatQty(p.value, summary.demand[p.value])}`)
        .join(' · ');

    // Types the waiting orders need a rate for.
    const missing = POULTRY_TYPES.filter(
        (p) =>
            !sellingRates[p.value].is_set &&
            orders.some(
                (o) =>
                    o.rate_pending &&
                    o.items.some((i) => i.poultry_type === p.value),
            ),
    );

    const filters: { value: Filter; label: string; count: number }[] = [
        { value: 'all', label: t('All'), count: orders.length },
        { value: 'open', label: t('To deliver'), count: summary.open },
        {
            value: 'done',
            label: t('Finished'),
            count: summary.delivered + summary.failed,
        },
        ...(summary.needs_confirmation > 0
            ? [
                  {
                      value: 'check' as const,
                      label: t('Needs checking'),
                      count: summary.needs_confirmation,
                  },
              ]
            : []),
        ...(summary.rate_pending > 0
            ? [
                  {
                      value: 'rate' as const,
                      label: t('Waiting for rate'),
                      count: summary.rate_pending,
                  },
              ]
            : []),
    ];

    return (
        <Page
            eyebrow={t('Sell')}
            title={t('All orders')}
            description={t(
                'Every customer order for the day: who gets what, which driver takes it, and what is paid. An order you give to a driver shows on their phone at once.',
            )}
            actions={
                <div className="flex flex-wrap gap-2">
                    {/* Most customers order the same every day. */}
                    <PostButton
                        action={OrderController.copy.form()}
                        data={{ date: nav.date }}
                        variant="outline"
                        className="h-11 rounded-xl px-4 font-semibold"
                    >
                        <CopyPlus />
                        {t('Same as last day')}
                    </PostButton>
                    <Button
                        asChild
                        variant="outline"
                        className="h-11 rounded-xl px-4 font-semibold"
                    >
                        <Link href={quick({ query: { date: nav.date } })}>
                            <TableProperties />
                            {t('Quick sheet')}
                        </Link>
                    </Button>
                    <Button
                        asChild
                        className="h-11 rounded-xl px-5 font-bold shadow-md shadow-primary/20"
                    >
                        <Link href={create({ query: { date: nav.date } })}>
                            <Plus />
                            {t('New order')}
                        </Link>
                    </Button>
                </div>
            }
        >
            <DateNav
                {...nav}
                href={(date) => ordersIndex.url({ query: { date } })}
                todayLabel={t("Today's orders")}
            />

            {/* The day's selling rates, and the day in four numbers */}
            <Panel className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:px-5">
                    <span className="me-1 text-xs font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                        {t('Selling rate')}
                    </span>
                    {POULTRY_TYPES.map((p) => (
                        <RateChip
                            key={p.value}
                            type={p.value}
                            rate={sellingRates[p.value]}
                            onClick={() => setRateType(p.value)}
                        />
                    ))}
                </div>
                <dl className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
                    <Stat
                        icon={ClipboardList}
                        label={t('Orders')}
                        value={String(summary.total)}
                        note={demand || t('No orders yet')}
                    />
                    <Stat
                        icon={Truck}
                        label={t('Still to deliver')}
                        value={String(summary.open)}
                        note={
                            summary.needs_confirmation > 0
                                ? t(':needs_confirmation need checking first', {
                                      needs_confirmation:
                                          summary.needs_confirmation,
                                  })
                                : t('All checked')
                        }
                    />
                    <Stat
                        icon={CheckCircle2}
                        label={t('Delivered')}
                        value={String(summary.delivered)}
                        note={t(':billed billed', {
                            billed: formatRupees(summary.billed),
                        })}
                    />
                    <Stat
                        icon={Wallet}
                        label={t('Not paid yet')}
                        value={formatRupees(summary.outstanding)}
                        note={t(':collected received', {
                            collected: formatRupees(summary.collected),
                        })}
                        tone={summary.outstanding > 0 ? 'critical' : undefined}
                    />
                </dl>
            </Panel>

            {/* Orders made before the day's rate was set */}
            {summary.rate_pending > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-status-critical/30 bg-status-critical/[0.07] px-4 py-3.5 sm:px-5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-status-critical/15 text-status-critical-text">
                        <AlertTriangle className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1 basis-64">
                        <p className="font-bold text-status-critical-text">
                            {t(
                                ':count order(s) are waiting for the day’s rate',
                                { count: summary.rate_pending },
                            )}
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {t(
                                'They were made with the last rate and cannot go to a driver until the rate is set. Their price updates by itself.',
                            )}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {missing.map((p) => (
                            <Button
                                key={p.value}
                                onClick={() => setRateType(p.value)}
                                className="h-10 rounded-xl bg-status-critical font-semibold text-white hover:bg-status-critical/90"
                            >
                                {t('Set :label rate', { label: p.label })}
                            </Button>
                        ))}
                    </div>
                </div>
            )}

            <Panel className="overflow-hidden">
                {/* Filters and search */}
                <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-5">
                    <div className="-mx-1 max-w-full overflow-x-auto px-1">
                        <Segmented
                            label={t('Show')}
                            value={filter}
                            onChange={setFilter}
                            options={filters.map((f) => ({
                                ...f,
                                dot:
                                    f.value === 'rate'
                                        ? 'bg-status-critical'
                                        : f.value === 'check'
                                          ? 'bg-status-warning'
                                          : undefined,
                            }))}
                            className="w-max"
                        />
                    </div>
                    <div className="relative ms-auto w-full sm:w-64">
                        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t('Find a customer or #number')}
                            aria-label={t('Find an order')}
                            className="h-10 rounded-xl ps-9"
                        />
                    </div>
                </div>

                {visible.length === 0 ? (
                    <EmptyState
                        icon={ClipboardList}
                        title={
                            orders.length === 0
                                ? t('No orders for this day')
                                : t('Nothing in this list')
                        }
                        description={
                            orders.length === 0
                                ? t(
                                      'Customers can send orders on WhatsApp, or press "New order" to add one.',
                                  )
                                : undefined
                        }
                        action={
                            orders.length === 0 && (
                                <Button asChild className="h-11 rounded-xl">
                                    <Link
                                        href={create({
                                            query: { date: nav.date },
                                        })}
                                    >
                                        <Plus />
                                        {t('New order')}
                                    </Link>
                                </Button>
                            )
                        }
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <>
                        {/* Column names (wide screens) */}
                        <div
                            className={cn(
                                'hidden border-b bg-muted/40 px-5 py-2.5 text-xs font-semibold text-muted-foreground',
                                COLUMNS,
                            )}
                        >
                            <Checkbox
                                checked={allChosen}
                                disabled={selectable.length === 0}
                                onCheckedChange={(checked) =>
                                    setSelected(checked ? selectable : [])
                                }
                                aria-label={t('Select all')}
                                className="size-[18px]"
                            />
                            <span>{t('Customer')}</span>
                            <span>{t('Items')}</span>
                            <span>{t('Driver')}</span>
                            <span className="text-end">{t('Amount')}</span>
                            <span>{t('Status')}</span>
                            <span className="sr-only">{t('Actions')}</span>
                        </div>

                        {/* Select all (phones) */}
                        {selectable.length > 0 && (
                            <label className="flex cursor-pointer items-center gap-2.5 border-b px-4 py-3 text-sm font-semibold lg:hidden">
                                <Checkbox
                                    checked={allChosen}
                                    onCheckedChange={(checked) =>
                                        setSelected(checked ? selectable : [])
                                    }
                                    className="size-5"
                                />
                                {t('Select all')}
                            </label>
                        )}

                        <ul className="divide-y">
                            {visible.map((order) => (
                                <OrderRow
                                    key={order.id}
                                    order={order}
                                    checked={chosen.includes(order.id)}
                                    onToggle={() => toggle(order.id)}
                                    onDeliver={() => setDelivering(order)}
                                    onFail={() => setFailing(order)}
                                    onCancel={() => setCancelling(order)}
                                    onDelete={() => setDeleting(order)}
                                    onFixRates={() => setFixingRates(order)}
                                    onSetBill={() => setBilling(order)}
                                    onDeadBirds={() => setDeadBirds(order)}
                                    onAssign={() => setAssigning([order])}
                                    onSplit={() => setSplitting(order)}
                                    onSendRest={() => setSendingRest(order)}
                                />
                            ))}
                        </ul>
                    </>
                )}
            </Panel>

            {/* Floats at the bottom while orders are ticked */}
            {chosen.length > 0 && (
                <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-2.5 ps-4 shadow-card-hover backdrop-blur">
                    <span className="me-auto text-sm font-bold">
                        {t(':count selected', { count: chosen.length })}
                    </span>
                    <Button
                        variant="ghost"
                        onClick={() => setSelected([])}
                        className="h-10 rounded-xl"
                    >
                        <X />
                        {t('Clear')}
                    </Button>
                    {/* Giving is sending: the orders show on the driver's phone at once. */}
                    <Button
                        onClick={() =>
                            setAssigning(
                                orders.filter((o) => chosen.includes(o.id)),
                            )
                        }
                        className="h-10 rounded-xl font-semibold"
                    >
                        <UserRound />
                        {t('Give to driver or trip')}
                    </Button>
                </div>
            )}

            <DeliverDialog
                order={delivering}
                onClose={() => setDelivering(null)}
                action={(id) => OrderController.deliver.form(id)}
                onVehicle={onVehicle}
                others={orders}
            />

            <SplitOrderDialog
                order={splitting}
                trips={trips}
                onClose={() => setSplitting(null)}
            />
            <SendRestDialog
                order={sendingRest}
                trips={trips}
                onClose={() => setSendingRest(null)}
            />

            {/* The bill typed by hand, before or after delivery */}
            <BillDialog
                order={billing}
                onClose={() => setBilling(null)}
                action={(id) => OrderController.bill.form(id)}
            />

            {/* Birds found dead after the delivery come off the bill */}
            <DeadBirdsDialog
                order={
                    deadBirds && {
                        id: deadBirds.id,
                        number: deadBirds.number,
                        customer: deadBirds.customer?.name ?? '',
                        paid: deadBirds.paid_amount,
                        note: deadBirds.dead_note,
                        items: deadBirds.items.map((item) => ({
                            id: item.id,
                            poultry_type: item.poultry_type,
                            delivered_quantity: item.delivered_quantity ?? 0,
                            kg_per_maund: item.kg_per_maund,
                            dead_quantity: item.dead_quantity,
                            manual_dead_amount: item.manual_dead_amount,
                            net_rate: item.billed_rate,
                        })),
                    }
                }
                onClose={() => setDeadBirds(null)}
                action={(id) => OrderController.dead.form(id)}
            />

            {/* Give the selected orders to a driver or a trip */}
            <GiveOrdersDialog
                key={`give-${(assigning ?? []).map((o) => o.id).join('-')}`}
                orders={assigning}
                onClose={() => setAssigning(null)}
                trips={trips}
                drivers={drivers}
                vehicles={vehicles}
                date={nav.date}
                today={nav.today}
            />

            {/* Delivery failed */}
            <FormDialog
                open={failing !== null}
                onOpenChange={(open) => !open && setFailing(null)}
                title={t('Delivery failed')}
                description={
                    failing
                        ? t(':name · order :number', {
                              name: failing.customer?.name,
                              number: failing.number,
                          })
                        : ''
                }
                action={failing ? OrderController.fail.form(failing.id) : null}
                submitLabel={t('Mark as failed')}
                destructive
                formKey={failing?.id}
            >
                {(errors) => (
                    <Field
                        label={t('What happened?')}
                        htmlFor="fail-reason"
                        error={errors.reason}
                    >
                        <Textarea
                            id="fail-reason"
                            name="reason"
                            required
                            rows={3}
                            autoFocus
                            placeholder={t(
                                'e.g. Shop was closed, customer refused',
                            )}
                        />
                    </Field>
                )}
            </FormDialog>

            {/* Cancel */}
            <FormDialog
                open={cancelling !== null}
                onOpenChange={(open) => !open && setCancelling(null)}
                title={t('Cancel this order?')}
                description={
                    cancelling
                        ? t(":name's order :number will be cancelled.", {
                              name: cancelling.customer?.name,
                              number: cancelling.number,
                          })
                        : ''
                }
                action={
                    cancelling
                        ? OrderController.cancel.form(cancelling.id)
                        : null
                }
                submitLabel={t('Cancel order')}
                destructive
            />

            {/* Delete for good */}
            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Delete this order?')}
                description={
                    deleting
                        ? deleting.paid_amount > 0
                            ? t(
                                  ":name's order :number will be deleted for good. The :paid already paid on it moves to their other unpaid orders (or stays as an advance).",
                                  {
                                      name: deleting.customer?.name,
                                      number: deleting.number,
                                      paid: formatRupees(deleting.paid_amount),
                                  },
                              )
                            : t(
                                  ":name's order :number will be deleted for good. This cannot be undone.",
                                  {
                                      name: deleting.customer?.name,
                                      number: deleting.number,
                                  },
                              )
                        : ''
                }
                action={
                    deleting ? OrderController.destroy.form(deleting.id) : null
                }
                submitLabel={t('Delete order')}
                destructive
            />

            {/* Correct the rate and discount on a delivered order */}
            <FormDialog
                open={fixingRates !== null}
                onOpenChange={(open) => !open && setFixingRates(null)}
                title={t('Change the rate')}
                description={
                    fixingRates
                        ? t(
                              ':name · order :number. The receivable is worked out again.',
                              {
                                  name: fixingRates.customer?.name,
                                  number: fixingRates.number,
                              },
                          )
                        : ''
                }
                action={
                    fixingRates
                        ? OrderController.rates.form(fixingRates.id)
                        : null
                }
                submitLabel={t('Save rate')}
                formKey={fixingRates?.id}
            >
                {(errors) =>
                    fixingRates?.items.map((item, i) => (
                        <div
                            key={item.id}
                            className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2"
                        >
                            <input
                                type="hidden"
                                name={`items[${i}][id]`}
                                value={item.id}
                            />
                            <TypeBadge
                                type={item.poultry_type}
                                className="justify-self-start sm:col-span-2"
                            />
                            <Field
                                label={t('Rate (:value)', {
                                    value: rateSuffix(item.poultry_type).slice(
                                        1,
                                    ),
                                })}
                                error={errors[`items.${i}.rate`]}
                            >
                                <RateInput
                                    type={item.poultry_type}
                                    name={`items[${i}][rate]`}
                                    min={0}
                                    submitBase
                                    defaultValue={item.rate}
                                />
                            </Field>
                            <Field
                                label={t('Discount (Rs per :value)', {
                                    value: rateSuffix(item.poultry_type).slice(
                                        1,
                                    ),
                                })}
                                error={errors[`items.${i}.discount`]}
                            >
                                <RateInput
                                    type={item.poultry_type}
                                    name={`items[${i}][discount]`}
                                    min={0}
                                    submitBase
                                    required={false}
                                    placeholder="0"
                                    defaultValue={item.discount || null}
                                />
                            </Field>
                        </div>
                    ))
                }
            </FormDialog>

            {/* Set the day's selling rate for one type */}
            <FormDialog
                open={rateType !== null}
                onOpenChange={(open) => !open && setRateType(null)}
                title={
                    rateType
                        ? t(':label selling rate', {
                              label: POULTRY[rateType].label,
                          })
                        : t('Selling rate')
                }
                description={t(
                    'The price customers pay on this day. Orders on the standard rate move to it by themselves.',
                )}
                action={OrderController.sellingRate.form()}
                submitLabel={t('Save rate')}
                formKey={rateType ?? 'rate'}
            >
                {(errors) =>
                    rateType && (
                        <>
                            <input
                                type="hidden"
                                name="rate_date"
                                value={nav.date}
                            />
                            <input
                                type="hidden"
                                name="poultry_type"
                                value={rateType}
                            />
                            <Field
                                label={t('Rate (:value)', {
                                    value: rateSuffix(rateType).slice(1),
                                })}
                                htmlFor="selling-rate"
                                error={errors.rate}
                            >
                                <RateInput
                                    id="selling-rate"
                                    type={rateType}
                                    submitBase
                                    autoFocus
                                    defaultValue={sellingRates[rateType].rate}
                                />
                            </Field>
                        </>
                    )
                }
            </FormDialog>
        </Page>
    );
}

/** One type's selling rate for the day; red while the day's own rate is missing. */
function RateChip({
    type,
    rate,
    onClick,
}: {
    type: PoultryType;
    rate: DayRate;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'group flex h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                rate.is_set
                    ? 'bg-card hover:bg-muted'
                    : 'border-status-critical/40 bg-status-critical/[0.07] hover:bg-status-critical/[0.12]',
            )}
            title={
                rate.is_set
                    ? t('Change the rate')
                    : t("The day's rate is not set")
            }
        >
            <span
                className={cn('size-2 rounded-full', POULTRY[type].dot)}
                aria-hidden="true"
            />
            <span className="font-semibold">{POULTRY[type].label}</span>
            {rate.is_set && rate.rate !== null ? (
                <span className="font-bold tabular-nums">
                    {formatTradeRate(type, rate.rate)}
                    <span className="text-xs font-medium text-muted-foreground">
                        {rateSuffix(type)}
                    </span>
                </span>
            ) : (
                <span className="font-bold text-status-critical-text">
                    {t('Set rate')}
                </span>
            )}
            <Pencil className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
        </button>
    );
}

function Stat({
    icon: Icon,
    label,
    value,
    note,
    tone,
}: {
    icon: LucideIcon;
    label: string;
    value: string;
    note: string;
    tone?: 'critical';
}) {
    return (
        <div className="min-w-0 bg-card px-4 py-4 sm:px-5">
            <dt className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
                {label}
            </dt>
            <dd
                className={cn(
                    'mt-1 truncate text-2xl leading-tight font-bold tabular-nums',
                    tone === 'critical' && 'text-status-critical-text',
                )}
            >
                {value}
            </dd>
            <dd className="mt-0.5 truncate text-xs text-muted-foreground">
                {note}
            </dd>
        </div>
    );
}

function OrderRow({
    order,
    checked,
    onToggle,
    onDeliver,
    onFail,
    onCancel,
    onDelete,
    onFixRates,
    onSetBill,
    onDeadBirds,
    onAssign,
    onSplit,
    onSendRest,
}: {
    order: Order;
    checked: boolean;
    onToggle: () => void;
    onDeliver: () => void;
    onFail: () => void;
    onCancel: () => void;
    onDelete: () => void;
    onFixRates: () => void;
    /** Type the bill by hand. */
    onSetBill: () => void;
    onDeadBirds: () => void;
    /** Give this one order to a driver (or another driver). */
    onAssign: () => void;
    /** Give a part of it to another driver. */
    onSplit: () => void;
    /** What was missing goes with another driver. */
    onSendRest: () => void;
}) {
    const open = isOpen(order);
    const delivered = isDelivered(order);
    const needsCheck = order.status === 'needs_confirmation';
    const waiting = order.rate_pending;
    const amount = delivered ? order.total_amount : order.estimated_amount;
    // Orders on an earlier day's rate may not go to a driver yet.
    const assignable = open && !waiting;

    return (
        <li
            className={cn(
                'relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-3 px-4 py-4 transition-colors sm:px-5',
                COLUMNS,
                waiting
                    ? 'bg-status-critical/[0.05] hover:bg-status-critical/[0.08]'
                    : needsCheck
                      ? 'bg-status-warning/[0.07]'
                      : 'hover:bg-muted/40',
                order.status === 'cancelled' && 'opacity-55',
                // A coloured edge so the row stands out in a long list.
                (waiting || needsCheck) &&
                    "before:absolute before:inset-y-0 before:start-0 before:w-[3px] before:content-['']",
                waiting
                    ? 'before:bg-status-critical'
                    : needsCheck && 'before:bg-status-warning',
            )}
        >
            {/* Tick */}
            <div className="pt-0.5 lg:pt-0">
                {open && !waiting ? (
                    <Checkbox
                        checked={checked}
                        onCheckedChange={onToggle}
                        className="size-[18px]"
                        aria-label={t('Select order :number', {
                            number: order.number,
                        })}
                    />
                ) : (
                    open && (
                        <Clock
                            className="size-[18px] text-status-critical-text/70"
                            aria-label={t("Waiting for the day's rate")}
                        />
                    )
                )}
            </div>

            {/* Who */}
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-bold">
                        {order.customer?.name}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        {order.number}
                    </span>
                    <SourceMark source={order.source} />
                    <SplitPill split={order.split} />
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    <bdi dir="ltr">{order.customer?.phone_display}</bdi>
                    {order.customer?.area && ` · ${order.customer.area}`}
                </p>
                {(order.note || order.failure_reason) && (
                    <p className="mt-1 truncate text-xs text-muted-foreground italic">
                        {order.failure_reason ?? order.note}
                    </p>
                )}
                {needsCheck && order.customer?.needs_review && (
                    <p className="mt-1 text-xs font-semibold text-status-warning-text">
                        {order.source === 'website'
                            ? t(
                                  'New customer from the website: check the name and address.',
                              )
                            : t(
                                  'New customer from WhatsApp: check the name and address.',
                              )}
                    </p>
                )}
            </div>

            {/* What */}
            <div className="col-start-2 flex min-w-0 flex-col gap-1.5 lg:col-start-auto">
                {order.items.map((item) => (
                    <span
                        key={item.id}
                        className="flex flex-wrap items-center gap-2 text-sm font-semibold"
                    >
                        <TypeBadge type={item.poultry_type} />
                        <span className="tabular-nums">
                            {delivered && item.delivered_quantity !== null
                                ? t(':delivered_quantity of :quantity', {
                                      delivered_quantity: formatDeliveryQty(
                                          item.poultry_type,
                                          item.delivered_quantity,
                                          item.kg_per_maund,
                                      ),
                                      quantity: formatQty(
                                          item.poultry_type,
                                          item.quantity,
                                      ),
                                  })
                                : formatDeliveryQty(
                                      item.poultry_type,
                                      item.quantity,
                                      item.kg_per_maund,
                                  )}
                        </span>
                        {delivered && item.dead_quantity > 0 && (
                            <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-status-critical/12 px-1.5 py-0.5 text-[11px] font-bold text-status-critical-text tabular-nums"
                                title={t('Dead birds')}
                            >
                                <Bird className="size-3" />
                                {t(':quantity dead', {
                                    quantity: formatBaseQty(
                                        item.poultry_type,
                                        item.dead_weight,
                                    ),
                                })}
                            </span>
                        )}
                        {item.discount > 0 && (
                            <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-status-good/12 px-1.5 py-0.5 text-[11px] font-bold text-status-good-text tabular-nums"
                                title={t('Discount')}
                            >
                                <BadgePercent className="size-3" />−
                                {rateText(item.poultry_type, item.discount)}
                            </span>
                        )}
                    </span>
                ))}
                <SplitNote order={order} />
            </div>

            {/* Driver */}
            <div className="col-start-2 min-w-0 text-sm lg:col-start-auto">
                {order.trip ? (
                    <div className="min-w-0">
                        {assignable ? (
                            <button
                                type="button"
                                onClick={onAssign}
                                title={t('Change driver')}
                                className="flex max-w-full items-center gap-1.5 rounded-md font-semibold underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                            >
                                <Truck className="size-4 shrink-0 text-muted-foreground" />
                                <span className="truncate">
                                    {tripLabel(order.trip)}
                                </span>
                            </button>
                        ) : (
                            <p className="flex items-center gap-1.5 font-semibold">
                                <Truck className="size-4 shrink-0 text-muted-foreground" />
                                <span className="truncate">
                                    {tripLabel(order.trip)}
                                </span>
                            </p>
                        )}
                        {/* With a driver it is on the phone, unless it still needs checking. */}
                        {open && (
                            <p
                                className={cn(
                                    'mt-0.5 flex items-center gap-1 text-xs font-semibold',
                                    order.sent_at
                                        ? 'text-status-good-text'
                                        : 'text-status-warning-text',
                                )}
                            >
                                {order.sent_at ? (
                                    <Smartphone className="size-3" />
                                ) : (
                                    <AlertTriangle className="size-3" />
                                )}
                                {order.sent_at
                                    ? t("On driver's phone")
                                    : t('Check it first')}
                            </p>
                        )}
                    </div>
                ) : assignable ? (
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={onAssign}
                        className="h-8 rounded-lg text-xs font-semibold"
                    >
                        <UserRound className="size-3.5" />
                        {t('Give to driver or trip')}
                    </Button>
                ) : open ? (
                    <p className="text-xs font-semibold text-status-critical-text">
                        {t('Not until the rate is set')}
                    </p>
                ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                )}
            </div>

            {/* How much */}
            <div className="col-start-2 flex items-baseline gap-2 lg:col-start-auto lg:block lg:text-end">
                <p className="text-base leading-tight font-bold tabular-nums">
                    {formatRupees(Math.round(amount))}
                </p>
                <p className="text-xs text-muted-foreground">
                    {delivered
                        ? order.outstanding > 0 && (
                              <span className="font-semibold text-status-critical-text tabular-nums">
                                  {t(':outstanding to pay', {
                                      outstanding: formatRupees(
                                          order.outstanding,
                                      ),
                                  })}
                              </span>
                          )
                        : amount > 0
                          ? waiting && order.manual_amount === null
                              ? t('on last rate')
                              : t('expected')
                          : t('no rate yet')}
                </p>
                {(open || delivered) && order.manual_amount !== null && (
                    <p className="text-[11px] font-semibold text-muted-foreground">
                        {t('typed by hand')}
                    </p>
                )}
                {order.dead_amount > 0 && (
                    <p
                        className="text-[11px] font-semibold text-status-critical-text tabular-nums"
                        title={order.dead_note ?? undefined}
                    >
                        {t(':amount off for dead birds', {
                            amount: formatRupees(Math.round(order.dead_amount)),
                        })}
                    </p>
                )}
                {order.discount_amount > 0 && (
                    <p className="text-[11px] font-semibold text-status-good-text tabular-nums">
                        {t(':amount off', {
                            amount: formatRupees(
                                Math.round(order.discount_amount),
                            ),
                        })}
                    </p>
                )}
            </div>

            {/* Where it stands */}
            <div className="col-start-2 flex flex-wrap items-center gap-1.5 lg:col-start-auto lg:flex-col lg:items-start">
                <OrderStatusPill status={order.status} />
                {waiting && (
                    <Pill tone="critical" icon={Clock}>
                        {t('Last day’s rate')}
                    </Pill>
                )}
                {delivered && <PaymentPill status={order.payment_status} />}
            </div>

            {/* Do */}
            <div className="col-span-2 flex items-center justify-end gap-2 lg:col-span-1">
                {needsCheck && (
                    <PostButton
                        action={OrderController.confirm.form(order.id)}
                        size="sm"
                        className="h-9 rounded-lg font-semibold"
                    >
                        <CheckCircle2 />
                        {t('Confirm')}
                    </PostButton>
                )}
                {open && !needsCheck && order.trip && (
                    <Button
                        size="sm"
                        onClick={onDeliver}
                        className="h-9 rounded-lg bg-status-good font-semibold text-white hover:bg-status-good/90"
                    >
                        <CheckCircle2 />
                        <span className="lg:sr-only">{t('Delivered')}</span>
                    </Button>
                )}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 rounded-lg"
                            aria-label={t('More actions for order :number', {
                                number: order.number,
                            })}
                        >
                            <MoreHorizontal />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                        {open && (
                            <>
                                <DropdownMenuItem asChild>
                                    <Link href={edit(order.id)}>
                                        <Pencil />
                                        {t('Edit order')}
                                    </Link>
                                </DropdownMenuItem>
                                {assignable && (
                                    <DropdownMenuItem onSelect={onAssign}>
                                        <UserRound />
                                        {order.trip
                                            ? t('Change driver')
                                            : t('Give to driver or trip')}
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onSelect={onSplit}>
                                    <Split />
                                    {t('Split this order')}
                                </DropdownMenuItem>
                                {order.split?.others.some((o) =>
                                    OPEN.includes(o.status),
                                ) && (
                                    <PostMenuItem
                                        action={OrderController.join.form(
                                            order.id,
                                        )}
                                    >
                                        <Combine />
                                        {t('Put the parts together')}
                                    </PostMenuItem>
                                )}
                                {order.trip && (
                                    <PostMenuItem
                                        action={OrderController.assign.form()}
                                        data={{ order_ids: [order.id] }}
                                    >
                                        <Undo2 />
                                        {t('Take back from driver')}
                                    </PostMenuItem>
                                )}
                                {!needsCheck && (
                                    <DropdownMenuItem onSelect={onDeliver}>
                                        <CheckCircle2 />
                                        {t('Delivered')}
                                    </DropdownMenuItem>
                                )}
                                {!needsCheck &&
                                    order.status !== 'in_transit' && (
                                        <PostMenuItem
                                            action={OrderController.start.form(
                                                order.id,
                                            )}
                                        >
                                            <Truck />
                                            {t('Mark on the way')}
                                        </PostMenuItem>
                                    )}
                                {!needsCheck && (
                                    <DropdownMenuItem onSelect={onFail}>
                                        <XCircle />
                                        {t('Delivery failed')}
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onSelect={onSetBill}>
                                    <Wallet />
                                    {t('Set the bill')}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onSelect={onCancel}
                                    className="text-destructive focus:text-destructive"
                                >
                                    <Ban />
                                    {t('Cancel order')}
                                </DropdownMenuItem>
                            </>
                        )}
                        {(order.split?.rest.length ?? 0) > 0 && (
                            <DropdownMenuItem onSelect={onSendRest}>
                                <Split />
                                {t('Send the rest')}
                            </DropdownMenuItem>
                        )}
                        {delivered && (
                            <DropdownMenuItem onSelect={onSetBill}>
                                <Wallet />
                                {t('Set the bill')}
                            </DropdownMenuItem>
                        )}
                        {delivered && (
                            <DropdownMenuItem onSelect={onFixRates}>
                                <Pencil />
                                {t('Change the rate')}
                            </DropdownMenuItem>
                        )}
                        {delivered && (
                            <DropdownMenuItem onSelect={onDeadBirds}>
                                <Bird />
                                {t('Dead birds')}
                            </DropdownMenuItem>
                        )}
                        {!open && (
                            <PostMenuItem
                                action={OrderController.reopen.form(order.id)}
                            >
                                <RotateCcw />
                                {t('Put back to pending')}
                            </PostMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            onSelect={onDelete}
                            className="text-destructive focus:text-destructive"
                        >
                            <Trash2 />
                            {t('Delete order')}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </li>
    );
}

/** A menu entry that posts straight away (no pop-up). */
function PostMenuItem({
    action,
    data = {},
    children,
}: {
    action: { action: string };
    data?: Record<string, number[] | string | number>;
    children: ReactNode;
}) {
    return (
        <DropdownMenuItem
            onSelect={() =>
                router.post(action.action, data, { preserveScroll: true })
            }
        >
            {children}
        </DropdownMenuItem>
    );
}

/** Give orders to a driver or a trip. It takes its place on the usual route by itself. */
function GiveOrdersDialog({
    orders,
    onClose,
    trips,
    drivers,
    vehicles,
    date,
    today,
}: {
    /** null = closed. */
    orders: Order[] | null;
    onClose: () => void;
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    date: string;
    today: string;
}) {
    const one = orders?.length === 1 ? orders[0] : null;
    const state = useGiveTo({ trips, drivers, date, start: one?.trip?.id });

    return (
        <FormDialog
            open={orders !== null}
            onOpenChange={(open) => !open && onClose()}
            title={one?.trip ? t('Change driver') : t('Give to driver or trip')}
            description={
                one
                    ? t(':name · order :number', {
                          name: one.customer?.name,
                          number: one.number,
                      })
                    : t(':count order(s) selected.', {
                          count: orders?.length ?? 0,
                      })
            }
            action={OrderController.assign.form()}
            submitLabel={t('Give')}
            canSubmit={state.target.ready}
        >
            {(errors) => (
                <>
                    {(orders ?? []).map((order, i) => (
                        <input
                            key={order.id}
                            type="hidden"
                            name={`order_ids[${i}]`}
                            value={order.id}
                        />
                    ))}
                    <GiveTo
                        state={state}
                        trips={trips}
                        drivers={drivers}
                        vehicles={vehicles}
                        date={date}
                        today={today}
                        errors={errors}
                    />
                </>
            )}
        </FormDialog>
    );
}

Orders.layout = {
    breadcrumbs: [{ title: t('All orders'), href: ordersIndex() }],
};
