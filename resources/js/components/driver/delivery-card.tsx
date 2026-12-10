import { Banknote, CheckCircle2, MapPin, Truck, XCircle } from 'lucide-react';
import DriverController from '@/actions/App/Http/Controllers/DriverController';
import { OrderStatusPill, PostButton, TypeBadge } from '@/components/app';
import { ContactButtons } from '@/components/driver/contact-buttons';
import { Button } from '@/components/ui/button';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, formatQtyLong } from '@/lib/poultry';
import type { Order } from '@/types/app';

/** One customer to deliver to, with the three things a driver can say about it. */
export function DeliveryCard({
    order,
    onDeliver,
    onFail,
}: {
    order: Order;
    onDeliver: () => void;
    onFail: () => void;
}) {
    const name = order.customer?.name ?? order.number;
    const place = [order.customer?.address, order.customer?.area]
        .filter(Boolean)
        .join(', ');
    const onTheWay = order.status === 'in_transit';

    return (
        <article className="grid gap-3 rounded-2xl border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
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
                {onTheWay && <OrderStatusPill status={order.status} />}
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
                            {formatQtyLong(item.poultry_type, item.quantity)}
                        </span>
                    </li>
                ))}
            </ul>

            {order.estimated_amount > 0 && (
                <p className="flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
                    <span className="flex items-center gap-2 text-base font-semibold text-muted-foreground">
                        <Banknote
                            className="size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {t('Money to take')}
                    </span>
                    <span className="text-2xl font-bold tabular-nums">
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

/** A finished delivery: one line. */
export function DeliveryDone({ order }: { order: Order }) {
    const delivered =
        order.status === 'delivered' || order.status === 'partially_delivered';

    return (
        <article className="grid gap-1.5 rounded-2xl border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
                        .map((item) =>
                            formatQty(
                                item.poultry_type,
                                item.delivered_quantity ?? item.quantity,
                            ),
                        )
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
        </article>
    );
}
