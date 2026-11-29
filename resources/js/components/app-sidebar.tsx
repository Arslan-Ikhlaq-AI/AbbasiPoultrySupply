import { Link } from '@inertiajs/react';
import {
    BarChart3,
    ClipboardList,
    LayoutGrid,
    MessageCircle,
    Package,
    Store,
    TrendingDown,
    Truck,
    Users,
} from 'lucide-react';
import AppLogo from '@/components/app-logo';
import type { UpcomingNavItem } from '@/components/nav-main';
import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import { dashboard } from '@/routes';
import { index as ratesIndex } from '@/routes/rates';
import { index as vendorsIndex } from '@/routes/vendors';
import { index as whatsappIndex } from '@/routes/whatsapp';
import type { NavItem } from '@/types';

const mainNavItems: NavItem[] = [
    {
        title: 'Dashboard',
        href: dashboard(),
        icon: LayoutGrid,
    },
];

const purchasingNavItems: NavItem[] = [
    { title: 'Daily rates', href: ratesIndex(), icon: TrendingDown },
    { title: 'Vendors', href: vendorsIndex(), icon: Store },
];

const integrationNavItems: NavItem[] = [
    { title: 'WhatsApp', href: whatsappIndex(), icon: MessageCircle },
];

// Modules that are planned but not built yet; shown greyed out with a "Soon" badge.
const upcomingNavItems: UpcomingNavItem[] = [
    { title: 'Orders', icon: ClipboardList },
    { title: 'Customers', icon: Users },
    { title: 'Deliveries', icon: Truck },
    { title: 'Inventory', icon: Package },
    { title: 'Reports', icon: BarChart3 },
];

export function AppSidebar() {
    return (
        <Sidebar collapsible="icon" variant="inset">
            <SidebarHeader className="pb-4">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            size="lg"
                            asChild
                            className="hover:bg-transparent active:bg-transparent"
                        >
                            <Link href={dashboard()} prefetch>
                                <AppLogo />
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent className="gap-4">
                <NavMain label="Overview" items={mainNavItems} />
                <NavMain label="Purchasing" items={purchasingNavItems} />
                <NavMain label="Integrations" items={integrationNavItems} />
                <NavMain label="Coming soon" upcoming={upcomingNavItems} />
            </SidebarContent>

            <SidebarFooter>
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
