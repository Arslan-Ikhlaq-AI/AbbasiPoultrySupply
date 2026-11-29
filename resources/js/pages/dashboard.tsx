import { Head, usePage } from '@inertiajs/react';
import {
    BarChart3,
    ClipboardList,
    Download,
    Drumstick,
    Plus,
    Table2,
    Truck,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DeliveryList } from '@/components/dashboard/delivery-list';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { RecentOrders } from '@/components/dashboard/recent-orders';
import {
    RevenueChart,
    RevenueTable,
} from '@/components/dashboard/revenue-chart';
import { StatCard } from '@/components/dashboard/stat-card';
import { StockLevels } from '@/components/dashboard/stock-levels';
import { Button } from '@/components/ui/button';
import { formatNumber, formatRupeesCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import type {
    DashboardStats,
    Delivery,
    Order,
    RevenuePoint,
    StockItem,
} from '@/types/dashboard';

type Props = {
    stats: DashboardStats;
    revenue: RevenuePoint[];
    orders: Order[];
    stock: StockItem[];
    deliveries: Delivery[];
};

const percentChange = ({
    today,
    yesterday,
}: {
    today: number;
    yesterday: number;
}) => (yesterday === 0 ? 0 : ((today - yesterday) / yesterday) * 100);

function greeting(): string {
    const hour = new Date().getHours();

    if (hour < 12) {
        return 'Good morning';
    }

    return hour < 17 ? 'Good afternoon' : 'Good evening';
}

const comingSoon = (feature: string) =>
    toast.info(`${feature} is coming soon`, {
        description: 'This dashboard is showing sample data for now.',
    });

export default function Dashboard({
    stats,
    revenue,
    orders,
    stock,
    deliveries,
}: Props) {
    const { auth } = usePage().props;
    const [revenueView, setRevenueView] = useState<'chart' | 'table'>('chart');

    const firstName = auth.user.name.split(' ')[0];
    const today = new Intl.DateTimeFormat('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(new Date());
    const periodTotal = revenue.reduce((sum, d) => sum + d.amount, 0);
    const lowStock = stock.filter((s) => s.quantity / s.capacity < 0.4).length;
    const inTransit = orders.filter((o) => o.status === 'in_transit').length;

    return (
        <>
            <Head title="Dashboard" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
                {/* Page header */}
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs font-semibold tracking-[0.16em] text-brand-orange uppercase">
                            {today}
                        </p>
                        <h1 className="mt-1.5 text-2xl font-bold sm:text-3xl">
                            {greeting()}, {firstName}
                        </h1>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            Here&apos;s how Abbasi Poultry Supply is doing
                            today.
                            <span className="rounded-full border border-dashed px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase">
                                Sample data
                            </span>
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            className="rounded-lg bg-card"
                            onClick={() => comingSoon('Exporting reports')}
                        >
                            <Download />
                            Export
                        </Button>
                        <Button
                            className="rounded-lg shadow-md shadow-primary/20"
                            onClick={() => comingSoon('Creating orders')}
                        >
                            <Plus />
                            New order
                        </Button>
                    </div>
                </div>

                {/* KPI tiles */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        featured
                        label="Revenue today"
                        value={formatRupeesCompact(stats.revenue.today)}
                        icon={Wallet}
                        delta={{
                            percent: percentChange(stats.revenue),
                            period: 'yesterday',
                        }}
                    />
                    <StatCard
                        label="Orders today"
                        value={formatNumber(stats.orders.today)}
                        icon={ClipboardList}
                        delta={{
                            percent: percentChange(stats.orders),
                            period: 'yesterday',
                        }}
                    />
                    <StatCard
                        label="Birds dispatched"
                        value={formatNumber(stats.birds.today)}
                        icon={Drumstick}
                        delta={{
                            percent: percentChange(stats.birds),
                            period: 'yesterday',
                        }}
                    />
                    <StatCard
                        label="Vehicles on the road"
                        value={`${stats.vehicles.on_road} of ${stats.vehicles.total}`}
                        icon={Truck}
                        footnote={`${inTransit} orders currently in transit`}
                    />
                </div>

                {/* Revenue + stock */}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                    <Panel className="xl:col-span-2">
                        <PanelHeader
                            title="Revenue"
                            description={`Last 14 days · ${formatRupeesCompact(periodTotal)} total`}
                            action={
                                <div
                                    role="group"
                                    aria-label="Revenue view"
                                    className="inline-flex rounded-lg bg-muted p-1"
                                >
                                    {(
                                        [
                                            ['chart', 'Chart', BarChart3],
                                            ['table', 'Table', Table2],
                                        ] as const
                                    ).map(([key, label, Icon]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            aria-pressed={revenueView === key}
                                            onClick={() => setRevenueView(key)}
                                            className={cn(
                                                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                                                revenueView === key
                                                    ? 'bg-card text-foreground shadow-sm'
                                                    : 'text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            <Icon className="size-3.5" />
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            }
                        />
                        <div className="flex flex-1 flex-col px-5 pt-4 pb-5 sm:px-6 sm:pb-6">
                            {revenueView === 'chart' ? (
                                <RevenueChart data={revenue} />
                            ) : (
                                <RevenueTable data={revenue} />
                            )}
                        </div>
                    </Panel>

                    <Panel>
                        <PanelHeader
                            title="Stock levels"
                            description={
                                lowStock > 0
                                    ? `${lowStock} item${lowStock === 1 ? '' : 's'} need restocking`
                                    : 'All items well stocked'
                            }
                        />
                        <div className="px-5 pt-5 pb-5 sm:px-6 sm:pb-6">
                            <StockLevels items={stock} />
                        </div>
                    </Panel>
                </div>

                {/* Orders + deliveries */}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                    <Panel className="xl:col-span-2">
                        <PanelHeader
                            title="Recent orders"
                            description="Latest orders received today"
                            action={
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="rounded-lg text-xs font-semibold"
                                    onClick={() =>
                                        comingSoon('The orders page')
                                    }
                                >
                                    View all
                                </Button>
                            }
                        />
                        <div className="pt-4 pb-2">
                            <RecentOrders orders={orders} />
                        </div>
                    </Panel>

                    <Panel>
                        <PanelHeader
                            title="Deliveries"
                            description={`${stats.vehicles.on_road} vehicles on the road`}
                        />
                        <div className="px-5 pt-5 pb-5 sm:px-6 sm:pb-6">
                            <DeliveryList deliveries={deliveries} />
                        </div>
                    </Panel>
                </div>
            </div>
        </>
    );
}

Dashboard.layout = {
    breadcrumbs: [
        {
            title: 'Dashboard',
            href: dashboard(),
        },
    ],
};
