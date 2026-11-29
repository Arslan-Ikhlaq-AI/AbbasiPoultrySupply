import { CheckCircle2, CircleDashed, Clock, Truck } from 'lucide-react';
import { formatRupees } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Order, OrderStatus } from '@/types/dashboard';

const statusStyles: Record<
    OrderStatus,
    { label: string; icon: typeof Truck; className: string }
> = {
    delivered: {
        label: 'Delivered',
        icon: CheckCircle2,
        className:
            'bg-status-good/10 text-status-good-text ring-status-good/20',
    },
    in_transit: {
        label: 'In transit',
        icon: Truck,
        className:
            'bg-chart-1/10 text-brand-blue ring-chart-1/20 dark:text-[#9fbcff]',
    },
    processing: {
        label: 'Processing',
        icon: Clock,
        className:
            'bg-brand-orange/10 text-[#b4520a] ring-brand-orange/25 dark:text-[#ffa45c]',
    },
    pending: {
        label: 'Pending',
        icon: CircleDashed,
        className: 'bg-muted text-muted-foreground ring-border',
    },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
    const style = statusStyles[status];
    const Icon = style.icon;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
                style.className,
            )}
        >
            <Icon className="size-3.5" aria-hidden="true" />
            {style.label}
        </span>
    );
}

export function RecentOrders({ orders }: { orders: Order[] }) {
    return (
        <>
            {/* Phones: stacked cards */}
            <ul className="divide-y border-t sm:hidden">
                {orders.map((order) => (
                    <li key={order.id} className="px-5 py-4">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="truncate font-semibold">
                                    {order.customer}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {order.items}
                                </p>
                            </div>
                            <p className="shrink-0 font-semibold tabular-nums">
                                {formatRupees(order.amount)}
                            </p>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                            <OrderStatusBadge status={order.status} />
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {order.id} · {order.time}
                            </span>
                        </div>
                    </li>
                ))}
            </ul>

            {/* Tablet and up: table */}
            <RecentOrdersTable orders={orders} />
        </>
    );
}

function RecentOrdersTable({ orders }: { orders: Order[] }) {
    return (
        <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] text-sm">
                <thead>
                    <tr className="border-y bg-muted/50 text-left text-[11px] tracking-wider text-muted-foreground uppercase">
                        <th className="py-2.5 pr-3 pl-5 font-semibold sm:pl-6">
                            Order
                        </th>
                        <th className="px-3 py-2.5 font-semibold">Customer</th>
                        <th className="px-3 py-2.5 text-right font-semibold">
                            Amount
                        </th>
                        <th className="px-3 py-2.5 font-semibold">Status</th>
                        <th className="py-2.5 pr-5 pl-3 text-right font-semibold sm:pr-6">
                            Time
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {orders.map((order) => (
                        <tr
                            key={order.id}
                            className="border-b transition-colors last:border-0 hover:bg-muted/40"
                        >
                            <td className="py-3.5 pr-3 pl-5 font-bold whitespace-nowrap sm:pl-6">
                                {order.id}
                            </td>
                            <td className="px-3 py-3.5">
                                <div className="font-semibold">
                                    {order.customer}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {order.items}
                                </div>
                            </td>
                            <td className="px-3 py-3.5 text-right font-semibold whitespace-nowrap tabular-nums">
                                {formatRupees(order.amount)}
                            </td>
                            <td className="px-3 py-3.5">
                                <OrderStatusBadge status={order.status} />
                            </td>
                            <td className="py-3.5 pr-5 pl-3 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:pr-6">
                                {order.time}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
