import { Link } from '@inertiajs/react';
import { Truck, UserRound } from 'lucide-react';
import { useState } from 'react';
import SettlementController from '@/actions/App/Http/Controllers/SettlementController';
import {
    DateNav,
    EmptyState,
    Field,
    FormDialog,
    moneyInputClass,
    OrderStatusPill,
    Page,
    Pill,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { PRINT_CSS } from '@/components/reports/print-css';
import {
    Empty,
    Money,
    num,
    PrintHeading,
    Section,
    SettlementBar,
    tableClass,
    td,
    th,
    theadClass,
    Tiles,
} from '@/components/settlements/settlement-ui';
import type {
    DriverDay,
    DriverReport,
    Settlement,
    SettlementPageProps,
} from '@/components/settlements/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatRate, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, rateSuffix } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { drivers as driversRoute } from '@/routes/settlements';

type Props = SettlementPageProps<DriverReport>;

/**
 * Driver settlement for one day: per driver, what they picked up from the
 * vendors, what they delivered to each customer, the money they took and
 * what is still owed. Settling records the cash each driver handed in.
 */
export default function DriverSettlement({
    report,
    settlement,
    changed,
    ...nav
}: Props) {
    const [settling, setSettling] = useState(false);
    const { drivers, totals } = report;
    const settled = settlement?.settled ?? false;
    const handedTotal = settled
        ? drivers.reduce(
              (sum, d) => sum + handedIn(settlement, d.driver.id, 0),
              0,
          )
        : null;

    return (
        <Page
            eyebrow={t('Settlement')}
            title={t('Driver settlement')}
            description={t(
                'What each driver picked up, delivered and collected on the day.',
            )}
        >
            <style>{PRINT_CSS}</style>
            <PrintHeading title={t('Driver settlement')} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(date) => driversRoute.url({ query: { date } })}
                />
            </div>

            <SettlementBar
                kind="driver"
                date={nav.date}
                settlement={settlement}
                changed={changed}
                canSettle={drivers.length > 0}
                nothingMessage={t('No driver worked on this day.')}
                onSettle={() => setSettling(true)}
            />

            {drivers.length === 0 ? (
                <EmptyState
                    icon={Truck}
                    title={t('No drivers on this day')}
                    description={t(
                        'Drivers show here once they are given a vehicle for the day.',
                    )}
                    action={
                        <Button
                            asChild
                            variant="outline"
                            className="rounded-xl"
                        >
                            <Link href={assignmentsIndex()}>
                                {t("Today's drivers")}
                            </Link>
                        </Button>
                    }
                />
            ) : (
                <>
                    <Tiles
                        items={[
                            {
                                label: t('Picked up from vendors'),
                                value: formatRupees(totals.vendor_amount),
                                hint: t(':done of :all pickups', {
                                    done: totals.pickups_done,
                                    all: totals.pickups,
                                }),
                            },
                            {
                                label: t('Delivered to customers'),
                                value: formatRupees(totals.sales),
                                hint: t(':done of :all orders', {
                                    done: totals.deliveries_done,
                                    all: totals.deliveries,
                                }),
                            },
                            {
                                label: t('Money drivers received'),
                                value: formatRupees(totals.received),
                                hint:
                                    handedTotal === null
                                        ? t('Cash :cash', {
                                              cash: formatRupees(
                                                  totals.received_cash,
                                              ),
                                          })
                                        : t('Cash handed in :amount', {
                                              amount: formatRupees(handedTotal),
                                          }),
                                tone: 'brand',
                            },
                            {
                                label: t('Customers still to pay'),
                                value: formatRupees(totals.outstanding),
                                tone:
                                    totals.outstanding > 0
                                        ? 'critical'
                                        : undefined,
                            },
                        ]}
                    />

                    {drivers.map((day) => (
                        <DriverCard
                            key={day.trip_id}
                            day={day}
                            settlement={settlement}
                        />
                    ))}
                </>
            )}

            <SettleDialog
                open={settling}
                onOpenChange={setSettling}
                date={nav.date}
                drivers={drivers}
                settlement={settlement}
            />
        </Page>
    );
}

/** What a driver handed in, as saved last time (or the fallback). */
function handedIn(
    settlement: Settlement | null,
    driverId: number,
    fallback: number,
): number {
    const value = settlement?.handovers[String(driverId)];

    return value === undefined ? fallback : Number(value);
}

function DriverCard({
    day,
    settlement,
}: {
    day: DriverDay;
    settlement: Settlement | null;
}) {
    const { totals } = day;
    const settled = settlement?.settled ?? false;
    const handed = handedIn(settlement, day.driver.id, 0);
    const difference = handed - totals.received_cash;

    return (
        <Section
            title={day.driver.name}
            description={
                <>
                    {day.vehicle.plate_number}
                    {day.vehicle.name && ` · ${day.vehicle.name}`}
                    {day.shift > 1 &&
                        ` · ${t('Shift :shift', { shift: day.shift })}`}
                    {day.driver.phone && ` · ${day.driver.phone}`}
                </>
            }
            action={
                settled ? (
                    <Pill tone={difference < 0 ? 'critical' : 'good'}>
                        {difference === 0
                            ? t('Cash matches')
                            : difference < 0
                              ? t('Short :amount', {
                                    amount: formatRupees(-difference),
                                })
                              : t('Over :amount', {
                                    amount: formatRupees(difference),
                                })}
                    </Pill>
                ) : (
                    <Pill tone={day.status === 'completed' ? 'good' : 'muted'}>
                        {day.status === 'completed'
                            ? t('Trip done')
                            : day.status === 'dispatched'
                              ? t('On the road')
                              : t('Not started')}
                    </Pill>
                )
            }
        >
            <dl className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6">
                <Figure
                    label={t('Picked up (vendor value)')}
                    value={formatRupees(totals.vendor_amount)}
                />
                <Figure
                    label={t('Delivered (sales)')}
                    value={formatRupees(totals.sales)}
                />
                <Figure
                    label={t('Received in cash')}
                    value={formatRupees(totals.received_cash)}
                    strong
                />
                <Figure
                    label={t('Received by bank / mobile')}
                    value={formatRupees(totals.received_other)}
                />
                <Figure
                    label={t('Customers still to pay')}
                    value={formatRupees(totals.outstanding)}
                    critical={totals.outstanding > 0}
                />
                <Figure
                    label={t('Cash handed in')}
                    value={settled ? formatRupees(handed) : t('Not settled')}
                    muted={!settled}
                />
            </dl>

            <div className="grid gap-0 divide-y">
                <PickupTable day={day} />
                <DeliveryTable day={day} />
                {day.stock.length > 0 && <StockTable day={day} />}
            </div>
        </Section>
    );
}

function Figure({
    label,
    value,
    strong,
    critical,
    muted,
}: {
    label: string;
    value: string;
    strong?: boolean;
    critical?: boolean;
    muted?: boolean;
}) {
    return (
        <div className="bg-card px-4 py-3">
            <dt className="text-xs font-medium text-muted-foreground">
                {label}
            </dt>
            <dd
                className={cn(
                    'mt-0.5 font-bold tabular-nums',
                    strong && 'text-primary',
                    critical && 'text-status-critical-text',
                    muted && 'font-medium text-muted-foreground',
                )}
            >
                {value}
            </dd>
        </div>
    );
}

function SubHeading({ children }: { children: string }) {
    return (
        <h3 className="px-5 pt-4 pb-2 text-sm font-bold sm:px-6">{children}</h3>
    );
}

function PickupTable({ day }: { day: DriverDay }) {
    return (
        <div>
            <SubHeading>{t('Picked up from vendors')}</SubHeading>
            {day.pickups.length === 0 ? (
                <Empty>{t('No pickups for this driver.')}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Vendor')}</th>
                                <th className={th}>{t('Type')}</th>
                                <th className={cn(th, num)}>{t('Planned')}</th>
                                <th className={cn(th, num)}>
                                    {t('Picked up')}
                                </th>
                                <th className={cn(th, num)}>{t('Rate')}</th>
                                <th className={cn(th, num)}>{t('Amount')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {day.pickups.map((p) => (
                                <tr key={p.id}>
                                    <td className={cn(td, 'font-semibold')}>
                                        {p.vendor}
                                    </td>
                                    <td className={td}>
                                        <TypeBadge type={p.poultry_type} />
                                    </td>
                                    <td
                                        className={cn(
                                            td,
                                            num,
                                            'text-muted-foreground',
                                        )}
                                    >
                                        {formatQty(
                                            p.poultry_type,
                                            p.planned_quantity,
                                        )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {p.collected ? (
                                            <span className="font-semibold">
                                                {formatQty(
                                                    p.poultry_type,
                                                    p.quantity,
                                                )}
                                            </span>
                                        ) : (
                                            <Pill tone="warning">
                                                {t('Not picked up')}
                                            </Pill>
                                        )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {p.rate === null
                                            ? '—'
                                            : formatRate(p.rate) +
                                              rateSuffix(p.poultry_type)}
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        <Money value={p.amount} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="border-t font-bold">
                            <tr>
                                <td className={td} colSpan={5}>
                                    {t('Total')}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(day.totals.vendor_amount)}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}

function DeliveryTable({ day }: { day: DriverDay }) {
    return (
        <div>
            <SubHeading>{t('Delivered to customers')}</SubHeading>
            {day.deliveries.length === 0 ? (
                <Empty>{t('No orders for this driver.')}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t('Customer')}</th>
                                <th className={th}>{t('Delivered')}</th>
                                <th className={th}>{t('Status')}</th>
                                <th className={cn(th, num)}>{t('Bill')}</th>
                                <th className={cn(th, num)}>{t('Received')}</th>
                                <th className={cn(th, num)}>
                                    {t('Still to pay')}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {day.deliveries.map((d) => (
                                <tr key={d.order_id}>
                                    <td className={td}>
                                        <span className="font-semibold">
                                            {d.customer}
                                        </span>
                                        <span className="block text-xs text-muted-foreground">
                                            {d.number}
                                            {d.area && ` · ${d.area}`}
                                        </span>
                                    </td>
                                    <td className={td}>
                                        <ul className="grid gap-1">
                                            {d.items.map((item, i) => (
                                                <li
                                                    key={i}
                                                    className="flex flex-wrap items-center gap-x-2 gap-y-1"
                                                >
                                                    <TypeBadge
                                                        type={item.poultry_type}
                                                        iconOnly
                                                    />
                                                    <span className="font-semibold whitespace-nowrap tabular-nums">
                                                        {formatQty(
                                                            item.poultry_type,
                                                            item.quantity,
                                                        )}
                                                    </span>
                                                    {item.rate !== null && (
                                                        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                            @{' '}
                                                            {formatRate(
                                                                item.rate,
                                                            )}
                                                        </span>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    </td>
                                    <td className={td}>
                                        <OrderStatusPill status={d.status} />
                                    </td>
                                    <td className={cn(td, num, 'font-bold')}>
                                        <Money value={d.total} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={d.received} />
                                        {d.received > 0 &&
                                            d.received !== d.received_cash && (
                                                <span className="block text-xs text-muted-foreground">
                                                    {t('Cash :amount', {
                                                        amount: formatRupees(
                                                            d.received_cash,
                                                        ),
                                                    })}
                                                </span>
                                            )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money
                                            value={d.outstanding}
                                            tone="owed"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="border-t font-bold">
                            <tr>
                                <td className={td} colSpan={3}>
                                    {t('Total')}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(day.totals.sales)}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(day.totals.received)}
                                </td>
                                <td className={cn(td, num)}>
                                    <Money
                                        value={day.totals.outstanding}
                                        tone="owed"
                                    />
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}

/** Birds in and out of the vehicle, and what is still on it. */
function StockTable({ day }: { day: DriverDay }) {
    return (
        <div className="pb-2">
            <SubHeading>{t('Birds on the vehicle')}</SubHeading>
            <div className="overflow-x-auto">
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t('Type')}</th>
                            <th className={cn(th, num)}>{t('Picked up')}</th>
                            <th className={cn(th, num)}>
                                {t('From warehouse')}
                            </th>
                            <th className={cn(th, num)}>{t('Delivered')}</th>
                            <th className={cn(th, num)}>{t('Returned')}</th>
                            <th className={cn(th, num)}>{t('Lost')}</th>
                            <th className={cn(th, num)}>
                                {t('Handed over / taken over')}
                            </th>
                            <th className={cn(th, num)}>{t('Still on it')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {day.stock.map((s) => {
                            const q = (v: number) =>
                                v === 0 ? '—' : formatQty(s.poultry_type, v);

                            return (
                                <tr key={s.poultry_type}>
                                    <td className={td}>
                                        <TypeBadge type={s.poultry_type} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.collected)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.loaded)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.delivered)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.returned)}
                                    </td>
                                    <td className={cn(td, num)}>{q(s.lost)}</td>
                                    <td className={cn(td, num)}>
                                        {s.handover > 0 ? '+' : ''}
                                        {q(s.handover)}
                                    </td>
                                    <td
                                        className={cn(
                                            td,
                                            num,
                                            'font-bold',
                                            s.left !== 0 &&
                                                'text-status-warning-text',
                                        )}
                                    >
                                        {q(s.left)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/**
 * Settle the day: how much cash each driver handed in. Starts at what they
 * took in cash (or the amounts saved last time, after an unsettle).
 */
function SettleDialog({
    open,
    onOpenChange,
    date,
    drivers,
    settlement,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    date: string;
    drivers: DriverDay[];
    settlement: Settlement | null;
}) {
    const initial = () =>
        Object.fromEntries(
            drivers.map((d) => [
                d.driver.id,
                String(
                    handedIn(settlement, d.driver.id, d.totals.received_cash),
                ),
            ]),
        );
    const [amounts, setAmounts] = useState<Record<string, string>>(initial);
    const [openedFor, setOpenedFor] = useState(open);

    // Start again from the saved figures each time the dialog opens.
    if (open !== openedFor) {
        setOpenedFor(open);

        if (open) {
            setAmounts(initial());
        }
    }

    const expected = drivers.reduce((s, d) => s + d.totals.received_cash, 0);
    const handed = drivers.reduce(
        (s, d) => s + (Number(amounts[d.driver.id]) || 0),
        0,
    );

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Settle drivers for the day')}
            description={t(
                'Enter the cash each driver handed in. It starts at the cash they took from customers.',
            )}
            action={SettlementController.settle.form('driver')}
            submitLabel={t('Settle this day')}
            wide
        >
            {(errors) => (
                <>
                    <input type="hidden" name="date" value={date} />

                    <ul className="grid gap-3">
                        {drivers.map((d) => {
                            const id = String(d.driver.id);
                            const diff =
                                (Number(amounts[id]) || 0) -
                                d.totals.received_cash;

                            return (
                                <li
                                    key={id}
                                    className="grid items-end gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_12rem]"
                                >
                                    <div className="min-w-0">
                                        <p className="flex items-center gap-2 font-bold">
                                            <UserRound
                                                className="size-4 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                            {d.driver.name}
                                        </p>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            {t('Took :amount in cash', {
                                                amount: formatRupees(
                                                    d.totals.received_cash,
                                                ),
                                            })}
                                            {diff !== 0 && (
                                                <>
                                                    {' · '}
                                                    <Money
                                                        value={diff}
                                                        tone="diff"
                                                    />{' '}
                                                    {diff < 0
                                                        ? t('short')
                                                        : t('over')}
                                                </>
                                            )}
                                        </p>
                                    </div>
                                    <Field
                                        label={t('Cash handed in')}
                                        htmlFor={`handover-${id}`}
                                        error={errors[`handovers.${id}`]}
                                    >
                                        <div className="relative">
                                            <RupeePrefix />
                                            <Input
                                                id={`handover-${id}`}
                                                name={`handovers[${id}]`}
                                                type="number"
                                                inputMode="decimal"
                                                min="0"
                                                step="any"
                                                value={amounts[id] ?? ''}
                                                onChange={(e) =>
                                                    setAmounts((a) => ({
                                                        ...a,
                                                        [id]: e.target.value,
                                                    }))
                                                }
                                                className={moneyInputClass}
                                            />
                                        </div>
                                    </Field>
                                </li>
                            );
                        })}
                    </ul>

                    <dl className="grid grid-cols-3 divide-x overflow-hidden rounded-xl bg-muted text-center rtl:divide-x-reverse">
                        <div className="p-3">
                            <dt className="text-xs text-muted-foreground">
                                {t('Cash taken')}
                            </dt>
                            <dd className="font-bold tabular-nums">
                                {formatRupees(expected)}
                            </dd>
                        </div>
                        <div className="p-3">
                            <dt className="text-xs text-muted-foreground">
                                {t('Handed in')}
                            </dt>
                            <dd className="font-bold tabular-nums">
                                {formatRupees(handed)}
                            </dd>
                        </div>
                        <div className="p-3">
                            <dt className="text-xs text-muted-foreground">
                                {t('Difference')}
                            </dt>
                            <dd className="font-bold">
                                <Money value={handed - expected} tone="diff" />
                            </dd>
                        </div>
                    </dl>

                    <Field
                        label={t('Note')}
                        htmlFor="settle-note"
                        error={errors.note}
                        optional
                    >
                        <Textarea
                            id="settle-note"
                            name="note"
                            rows={2}
                            maxLength={1000}
                            defaultValue={settlement?.note ?? ''}
                            placeholder={t(
                                'e.g. Bilal will bring the Rs 500 short tomorrow',
                            )}
                        />
                    </Field>
                    {errors.date && (
                        <p className="text-sm text-destructive">
                            {errors.date}
                        </p>
                    )}
                </>
            )}
        </FormDialog>
    );
}

DriverSettlement.layout = {
    breadcrumbs: [{ title: t('Driver settlement'), href: driversRoute() }],
};
