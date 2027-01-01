import { Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    BadgePercent,
    Ban,
    CheckCircle2,
    ClipboardList,
    Gauge,
    History,
    Pencil,
    Plus,
    StickyNote,
    Truck,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import {
    EmptyState,
    OrderStatusPill,
    Page,
    PaymentPill,
    Pill,
    TypeBadge,
} from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { SourceMark } from '@/components/customers/customer-marks';
import { DiscountChips } from '@/components/customers/discount-chips';
import { customerFormMessage, FormLinkButton } from '@/components/form-link';
import { Panel } from '@/components/dashboard/panel';
import { StatCard } from '@/components/dashboard/stat-card';
import { formatDate } from '@/components/payments/format';
import { PaymentDialog } from '@/components/payments/payment-dialog';
import type { PaymentTarget } from '@/components/payments/payment-dialog';
import { PaymentHistory } from '@/components/payments/payment-history';
import { Button } from '@/components/ui/button';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, formatQty } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import {
    edit,
    formLink,
    index as customersIndex,
    show,
} from '@/routes/customers';
import { create as orderCreate, index as ordersIndex } from '@/routes/orders';
import type { Customer, Order, Payment } from '@/types/app';

type Props = {
    customer: Customer;
    /** How much of the opening balance is still not paid. */
    openingOutstanding: number;
    /** Newest first, at most 100. The `customer` is not included. */
    orders: Order[];
    /** Newest first, at most 100. */
    payments: Payment[];
    today: string;
};

type Tab = 'orders' | 'payments';

/** The server sends at most this many orders / payments. */
const HISTORY_LIMIT = 100;

const isDelivered = (order: Order) =>
    order.status === 'delivered' || order.status === 'partially_delivered';
const isFinished = (order: Order) =>
    order.status === 'failed' || order.status === 'cancelled';

export default function CustomerShow({
    customer,
    openingOutstanding,
    orders,
    payments,
    today,
}: Props) {
    const { can } = usePage().props.auth;
    const [tab, setTab] = useState<Tab>('orders');
    const [paying, setPaying] = useState<PaymentTarget | null>(null);

    const payer = {
        id: customer.id,
        name: customer.name,
        balance: customer.balance,
    };
    const unpaid = orders.filter(
        (o) => isDelivered(o) && o.outstanding > 0,
    ).length;
    const ordersCount = customer.orders_count ?? orders.length;
    const limitLeft =
        customer.credit_limit === null
            ? null
            : customer.credit_limit - Math.max(0, customer.balance);

    const details = [
        // Isolated, so the number keeps its order inside Urdu text.
        `\u2066${customer.phone_display}\u2069`,
        customer.contact_person,
        customer.area,
        customer.address,
        customer.route_position !== null &&
            t('Stop :number on the route', {
                number: customer.route_position,
            }),
    ]
        .filter(Boolean)
        .join(' · ');

    const tabs: {
        value: Tab;
        label: string;
        icon: LucideIcon;
        count: number;
    }[] = [
        {
            value: 'orders',
            label: t('Orders'),
            icon: ClipboardList,
            count: orders.length,
        },
        {
            value: 'payments',
            label: t('Payments'),
            icon: Wallet,
            count: payments.length,
        },
    ];

    return (
        <Page
            eyebrow={t('Customer')}
            title={customer.name}
            description={details}
            actions={
                <>
                    <ContactLinks
                        phone={customer.phone}
                        name={customer.name}
                        labels
                    />
                    {customer.form_url && customer.is_active && (
                        <FormLinkButton
                            label={t('Order link')}
                            className="h-11 rounded-xl bg-card px-4 font-semibold"
                            url={customer.form_url}
                            phone={customer.phone}
                            message={customerFormMessage(customer.form_url)}
                            resetUrl={formLink.url(customer.id)}
                            sendLabel={t('Send order link on WhatsApp')}
                        />
                    )}
                    {can.operations && (
                        <Button
                            asChild
                            variant="outline"
                            className="h-11 rounded-xl bg-card px-4 font-semibold"
                        >
                            <Link href={edit(customer.id)}>
                                <Pencil />
                                {t('Edit')}
                            </Link>
                        </Button>
                    )}
                    {can.operations && customer.is_active && (
                        <Button
                            asChild
                            variant="outline"
                            className="h-11 rounded-xl bg-card px-4 font-semibold"
                        >
                            <Link
                                href={orderCreate({
                                    query: { customer: customer.id },
                                })}
                            >
                                <Plus />
                                {t('New order')}
                            </Link>
                        </Button>
                    )}
                    {can.payments && (
                        <Button
                            onClick={() => setPaying({ customer: payer })}
                            className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                        >
                            <Wallet />
                            {t('Receive payment')}
                        </Button>
                    )}
                </>
            }
        >
            {(customer.source !== 'manual' ||
                customer.is_random ||
                !customer.is_active ||
                customer.over_limit) && (
                <div className="-mt-2 flex flex-wrap items-center gap-2">
                    <SourceMark source={customer.source} />
                    {customer.is_random && (
                        <Pill tone="warning">{t('Random customer')}</Pill>
                    )}
                    {!customer.is_active && (
                        <Pill tone="muted" icon={Ban}>
                            {t('Inactive')}
                        </Pill>
                    )}
                    {customer.over_limit && (
                        <Pill tone="critical" icon={AlertTriangle}>
                            {t('Over limit')}
                        </Pill>
                    )}
                </div>
            )}

            {customer.needs_review && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-status-warning/40 bg-status-warning/10 p-4">
                    <AlertTriangle
                        className="size-6 shrink-0 text-status-warning-text"
                        aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 basis-56">
                        <p className="font-bold">{t('Needs checking')}</p>
                        <p className="text-sm text-muted-foreground">
                            {customer.source === 'website'
                                ? t(
                                      'This customer was added from a website order. Check the name and address.',
                                  )
                                : t(
                                      'This customer was added from a WhatsApp order. Check the name and address.',
                                  )}
                        </p>
                    </div>
                    {can.operations && (
                        <Button
                            asChild
                            className="h-11 rounded-xl font-semibold"
                        >
                            <Link href={edit(customer.id)}>
                                <CheckCircle2 />
                                {t('Check details')}
                            </Link>
                        </Button>
                    )}
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    featured
                    label={
                        customer.balance > 0
                            ? t('Receivable')
                            : customer.balance < 0
                              ? t('Paid in advance')
                              : t('Balance')
                    }
                    value={
                        customer.balance === 0
                            ? t('Nothing receivable')
                            : formatRupees(Math.abs(customer.balance))
                    }
                    icon={Wallet}
                    footnote={
                        customer.balance > 0
                            ? unpaid > 0
                                ? unpaid === 1
                                    ? t(':unpaid delivery not fully paid', {
                                          unpaid,
                                      })
                                    : t(':unpaid deliveries not fully paid', {
                                          unpaid,
                                      })
                                : t('Not paid yet')
                            : customer.balance < 0
                              ? t('Extra money kept for the next order')
                              : t('All paid')
                    }
                />
                <StatCard
                    label={t('Old balance not paid')}
                    value={formatRupees(openingOutstanding)}
                    icon={History}
                    footnote={
                        customer.opening_balance > 0
                            ? t('Started with :opening_balance', {
                                  opening_balance: formatRupees(
                                      customer.opening_balance,
                                  ),
                              })
                            : t('No old balance')
                    }
                />
                <StatCard
                    label={t('Credit limit')}
                    value={
                        customer.credit_limit === null
                            ? 'No limit'
                            : formatRupees(customer.credit_limit)
                    }
                    icon={Gauge}
                    footnote={
                        limitLeft === null
                            ? t('No limit on the receivable')
                            : limitLeft < 0
                              ? t('Over the limit by :limit_left', {
                                    limit_left: formatRupees(-limitLeft),
                                })
                              : t(':limit_left more allowed', {
                                    limit_left: formatRupees(limitLeft),
                                })
                    }
                />
                <StatCard
                    label={t('Orders')}
                    value={String(ordersCount)}
                    icon={ClipboardList}
                    footnote={
                        ordersCount === 0
                            ? t('No orders yet')
                            : t('Last one :delivery_date', {
                                  delivery_date: formatDate(
                                      orders[0]?.delivery_date ?? today,
                                  ),
                              })
                    }
                />
            </div>

            {/* The usual discount, filled into every new order */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border bg-card px-4 py-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                    <BadgePercent
                        className="size-4 text-status-good"
                        aria-hidden="true"
                    />
                    {t('Usual discount')}
                </span>
                <DiscountChips
                    discounts={customer.discounts}
                    empty={t('No discount: pays the day’s rate')}
                    className="flex-1"
                />
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                    {t('Broiler')}{' '}
                    <span className="rounded-full bg-brand-orange/12 px-2 py-0.5 text-xs text-brand-orange tabular-nums">
                        {t(':kg kg per maund', {
                            kg: customer.broiler_kg_per_maund,
                        })}
                    </span>
                </span>
                {can.operations && (
                    <Link
                        href={edit(customer.id)}
                        className="text-sm font-semibold text-primary hover:underline"
                    >
                        {t('Change')}
                    </Link>
                )}
            </div>

            {customer.notes && (
                <p className="flex items-start gap-2.5 rounded-2xl border bg-card p-4 text-sm">
                    <StickyNote
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="whitespace-pre-line">
                        {customer.notes}
                    </span>
                </p>
            )}

            <Panel>
                <div
                    role="tablist"
                    aria-label={t('History')}
                    className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-6 sm:pt-5"
                >
                    {tabs.map((t) => (
                        <button
                            key={t.value}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.value}
                            onClick={() => setTab(t.value)}
                            className={cn(
                                'flex h-11 items-center gap-2 rounded-full border px-5 text-sm font-semibold transition-colors',
                                tab === t.value
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'bg-card text-muted-foreground hover:bg-muted',
                            )}
                        >
                            <t.icon className="size-4" aria-hidden="true" />
                            {t.label}
                            <span className="tabular-nums opacity-80">
                                {t.count}
                            </span>
                        </button>
                    ))}
                </div>

                {tab === 'orders' &&
                    (orders.length === 0 ? (
                        <EmptyState
                            icon={ClipboardList}
                            title={t('No orders yet')}
                            description={t(
                                'Orders for this customer will show here.',
                            )}
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <ul className="mt-4 divide-y border-t">
                            {orders.map((order) => (
                                <OrderRow
                                    key={order.id}
                                    order={order}
                                    canOpen={can.operations}
                                    onPay={
                                        can.payments
                                            ? () =>
                                                  setPaying({
                                                      customer: payer,
                                                      order,
                                                  })
                                            : undefined
                                    }
                                />
                            ))}
                        </ul>
                    ))}

                {tab === 'payments' &&
                    (payments.length === 0 ? (
                        <EmptyState
                            icon={Wallet}
                            title={t('No payments yet')}
                            description={
                                can.payments
                                    ? t(
                                          'When this customer pays, press "Receive payment".',
                                      )
                                    : t(
                                          'Money received from this customer will show here.',
                                      )
                            }
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <div className="mt-4 border-t">
                            <PaymentHistory
                                payments={payments}
                                customerName={customer.name}
                                canRemove={can.admin}
                            />
                        </div>
                    ))}

                {(tab === 'orders' ? orders : payments).length >=
                    HISTORY_LIMIT && (
                    <p className="border-t px-4 py-3 text-center text-xs text-muted-foreground sm:px-6">
                        {t('Showing the newest :history_limit.', {
                            history_limit: HISTORY_LIMIT,
                        })}
                    </p>
                )}
            </Panel>

            <PaymentDialog
                target={paying}
                onClose={() => setPaying(null)}
                today={today}
            />
        </Page>
    );
}

function OrderRow({
    order,
    canOpen,
    onPay,
}: {
    order: Order;
    /** May this person open the Orders page? */
    canOpen: boolean;
    onPay?: () => void;
}) {
    const delivered = isDelivered(order);
    const finished = isFinished(order);

    return (
        <li
            className={cn(
                'flex flex-wrap items-start gap-x-4 gap-y-3 px-4 py-4 sm:px-6',
                order.status === 'cancelled' && 'opacity-60',
            )}
        >
            {/* When and what */}
            <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                    <span>{formatDate(order.delivery_date)}</span>
                    {canOpen ? (
                        <Link
                            href={ordersIndex.url({
                                query: { date: order.delivery_date },
                            })}
                            className="rounded text-xs font-medium text-muted-foreground tabular-nums underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                            title={t("Open this day's orders")}
                        >
                            {order.number}
                        </Link>
                    ) : (
                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                            {order.number}
                        </span>
                    )}
                    <SourceMark source={order.source} />
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {order.items.map((item) => (
                        <span
                            key={item.id}
                            className="inline-flex items-center gap-2 text-sm font-semibold"
                        >
                            <TypeBadge type={item.poultry_type} />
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
                    ))}
                </div>
                {(order.note || order.failure_reason) && (
                    <p className="mt-1.5 text-xs text-muted-foreground italic">
                        {order.failure_reason ?? order.note}
                    </p>
                )}
            </div>

            {/* Status */}
            <div className="flex basis-40 flex-col items-start gap-1.5">
                <OrderStatusPill status={order.status} />
                {order.trip && (
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Truck className="size-3.5" aria-hidden="true" />
                        {order.trip.label}
                    </span>
                )}
            </div>

            {/* Money */}
            <div className="basis-32 text-end">
                {delivered ? (
                    <>
                        <p className="text-lg leading-tight font-bold tabular-nums">
                            {formatRupees(order.total_amount)}
                        </p>
                        <div className="mt-1 flex flex-col items-end gap-1">
                            <PaymentPill status={order.payment_status} />
                            {order.outstanding > 0 && (
                                <span className="text-xs font-semibold text-status-critical-text tabular-nums">
                                    {t(':outstanding to pay', {
                                        outstanding: formatRupees(
                                            order.outstanding,
                                        ),
                                    })}
                                </span>
                            )}
                        </div>
                    </>
                ) : finished ? (
                    <p className="text-sm text-muted-foreground">
                        {t('No bill')}
                    </p>
                ) : (
                    <>
                        <p className="text-lg leading-tight font-bold tabular-nums">
                            {formatRupees(order.estimated_amount)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {order.estimated_amount > 0
                                ? t('expected')
                                : t('no rate yet')}
                        </p>
                    </>
                )}
            </div>

            {delivered && order.outstanding > 0 && onPay && (
                <div className="flex w-full justify-end sm:w-auto">
                    <Button
                        variant="outline"
                        onClick={onPay}
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Wallet />
                        {t('Pay this delivery')}
                    </Button>
                </div>
            )}
        </li>
    );
}

CustomerShow.layout = (props: Props) => ({
    breadcrumbs: [
        { title: t('Customers'), href: customersIndex() },
        { title: props.customer.name, href: show(props.customer.id) },
    ],
});
