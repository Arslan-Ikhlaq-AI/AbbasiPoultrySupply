import {
    Banknote,
    CheckCircle2,
    Lock,
    MapPin,
    Phone,
    Truck,
    XCircle,
} from 'lucide-react';
import DriverController from '@/actions/App/Http/Controllers/DriverController';
import { OrderStatusPill, PostButton, TypeBadge } from '@/components/app';
import { ContactButtons } from '@/components/driver/contact-buttons';
import type { TypeStock } from '@/components/driver/vehicle-stock';
import {
    deliveredGap,
    vehicleGap,
    VehicleGapNote,
} from '@/components/orders/vehicle-gap';
import { SplitNote } from '@/components/orders/split-note';
import { Button } from '@/components/ui/button';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, formatQty } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Order } from '@/types/app';

/** One customer to deliver to, with the three things a driver can say about it. */
export function DeliveryCard({
    order,
    stock,
    others,
    onDeliver,
    onFail,
}: {
    order: Order;
    /** What is on the vehicle now, and the stops on this trip. */
    stock: TypeStock[];
    others: Order[];
    onDeliver: () => void;
    onFail: () => void;
}) {
    const name = order.customer?.name ?? order.number;
    const place = [order.customer?.address, order.customer?.area]
        .filter(Boolean)
        .join(', ');
    const onTheWay = order.status === 'in_transit';
    // Not before everything is collected: until then the vehicle is not full yet.
    const gaps = stock
        .filter((s) => s.to_collect <= 0)
        .map((s) =>
            vehicleGap(
                order,
                s.poultry_type,
                { quantity: s.on_vehicle, toDeliver: s.to_deliver },
                others,
            ),
        )
        .filter((gap) => gap !== null);

    return (
        <article className="page-enter grid grid-cols-1 gap-3 rounded-2xl border-2 border-brand-orange bg-card p-4 shadow-card-hover">
            <div className="flex items-start gap-3">
                <StopNumber
                    order={order}
                    className="bg-brand-orange text-white"
                />
                <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold tracking-wide text-brand-orange uppercase">
                        {onTheWay ? t('On the way') : t('Your next stop')}
                    </p>
                    <h3 className="text-xl leading-tight font-bold">{name}</h3>
                    {place && (
                        <p className="mt-1 flex items-start gap-1.5 text-base text-muted-foreground">
                            <MapPin
                                className="mt-0.5 size-5 shrink-0"
                                aria-hidden="true"
                            />
                            {place}
                        </p>
                    )}
                </div>
            </div>

            <ul className="grid gap-2">
                {order.items.map((item) => (
                    <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-3"
                    >
                        <TypeBadge
                            type={item.poultry_type}
                            className="px-3 py-1.5 text-sm"
                        />
                        <span className="text-2xl font-bold tabular-nums">
                            {formatDeliveryQty(
                                item.poultry_type,
                                item.quantity,
                                item.kg_per_maund,
                            )}
                        </span>
                    </li>
                ))}
            </ul>

            <SplitNote order={order} driver />

            {gaps.map((gap) => (
                <VehicleGapNote key={gap.type} gap={gap} />
            ))}

            {order.estimated_amount > 0 && (
                <p className="flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
                    <span className="flex items-center gap-2 text-base font-semibold text-muted-foreground">
                        <Banknote
                            className="size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {t('Money to take')}
                    </span>
                    <span className="text-2xl font-bold whitespace-nowrap tabular-nums">
                        {formatRupees(order.estimated_amount)}
                    </span>
                </p>
            )}

            {order.note && (
                <p className="text-base text-muted-foreground italic">
                    {order.note}
                </p>
            )}

            {order.customer && (
                <ContactButtons
                    phone={order.customer.phone}
                    name={name}
                    whatsapp
                />
            )}

            {!onTheWay && (
                <PostButton
                    action={DriverController.start.form(order.id)}
                    className="h-14 w-full rounded-xl text-lg font-bold"
                >
                    <Truck className="size-6" />
                    {t('On the way')}
                </PostButton>
            )}

            <div className="grid grid-cols-2 gap-2">
                <Button
                    onClick={onDeliver}
                    className="h-14 rounded-xl bg-status-good text-lg font-bold text-white hover:bg-status-good/90"
                >
                    <CheckCircle2 className="size-6" />
                    {t('Delivered')}
                </Button>
                <Button
                    variant="outline"
                    onClick={onFail}
                    className="h-14 rounded-xl text-base font-bold whitespace-normal text-status-critical-text hover:text-status-critical-text"
                >
                    <XCircle className="size-6" />
                    {t('Not delivered')}
                </Button>
            </div>
        </article>
    );
}

/** A later stop: it opens by itself when the ones before it are done. */
export function DeliveryLocked({ order }: { order: Order }) {
    const place = order.customer?.area ?? order.customer?.address;

    return (
        <article className="flex items-center gap-3 rounded-2xl border bg-card/60 px-4 py-3">
            <StopNumber
                order={order}
                className="bg-muted text-muted-foreground"
            />
            <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg leading-tight font-bold">
                    {order.customer?.name ?? order.number}
                </h3>
                <p className="truncate text-sm text-muted-foreground">
                    {[
                        place,
                        ...order.items.map((item) =>
                            formatQty(item.poultry_type, item.quantity),
                        ),
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </p>
            </div>
            {order.customer && (
                <a
                    href={`tel:+${order.customer.phone}`}
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl border bg-card transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    aria-label={t('Call :name', { name: order.customer.name })}
                >
                    <Phone className="size-5" aria-hidden="true" />
                </a>
            )}
            <Lock
                className="size-5 shrink-0 text-muted-foreground"
                role="img"
                aria-label={t('Finish the stops before this one first')}
            />
        </article>
    );
}

/** The stop's number on the route. */
function StopNumber({ order, className }: { order: Order; className: string }) {
    return (
        <span
            className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-full text-lg font-extrabold tabular-nums',
                className,
            )}
        >
            {order.stop_number}
        </span>
    );
}

/** A finished delivery: one line. */
export function DeliveryDone({ order }: { order: Order }) {
    const delivered =
        order.status === 'delivered' || order.status === 'partially_delivered';

    return (
        <article className="grid gap-1.5 rounded-2xl border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <StopNumber
                    order={order}
                    className={
                        delivered
                            ? 'bg-status-good/12 text-status-good-text'
                            : 'bg-status-critical/12 text-status-critical-text'
                    }
                />
                <h3 className="min-w-0 flex-1 basis-32 truncate text-lg font-bold">
                    {order.customer?.name ?? order.number}
                </h3>
                <OrderStatusPill status={order.status} />
                {delivered && (
                    <span className="flex items-center gap-1.5 text-base font-bold tabular-nums">
                        <Banknote
                            className="size-5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />
                        {formatRupees(order.paid_amount)}
                    </span>
                )}
            </div>
            {delivered ? (
                <p className="text-sm text-muted-foreground">
                    {order.items
                        .map((item) => {
                            const gap = deliveredGap(order, item);
                            const quantity = formatQty(
                                item.poultry_type,
                                item.delivered_quantity ?? item.quantity,
                            );

                            if (gap === 0) {
                                return quantity;
                            }

                            const difference = formatQty(
                                item.poultry_type,
                                Math.abs(gap),
                            );

                            return gap > 0
                                ? t(':quantity (:difference extra)', {
                                      quantity,
                                      difference,
                                  })
                                : t(':quantity (:difference less)', {
                                      quantity,
                                      difference,
                                  });
                        })
                        .join(' · ')}
                    {' · '}
                    {order.paid_amount > 0
                        ? t('money received')
                        : t('no money taken')}
                </p>
            ) : (
                order.failure_reason && (
                    <p className="text-sm text-muted-foreground italic">
                        {order.failure_reason}
                    </p>
                )
            )}
            <SplitNote order={order} driver className="text-sm" />
        </article>
    );
}
