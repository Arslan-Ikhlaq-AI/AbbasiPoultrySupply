import { Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import { useCurrentUrl } from '@/hooks/use-current-url';
import type { NavItem } from '@/types';

export type UpcomingNavItem = {
    title: string;
    icon: LucideIcon;
};

const activeClasses =
    'data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:shadow-[inset_3px_0_0_var(--sidebar-primary)]';

export function NavMain({
    label = 'Platform',
    items = [],
    upcoming = [],
}: {
    label?: string;
    items?: NavItem[];
    upcoming?: UpcomingNavItem[];
}) {
    const { isCurrentUrl } = useCurrentUrl();

    return (
        <SidebarGroup className="px-2 py-0">
            <SidebarGroupLabel className="text-[10px] font-semibold tracking-[0.16em] text-sidebar-foreground/60 uppercase">
                {label}
            </SidebarGroupLabel>
            <SidebarMenu>
                {items.map((item) => (
                    <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                            asChild
                            isActive={isCurrentUrl(item.href)}
                            tooltip={{ children: item.title }}
                            className={activeClasses}
                        >
                            <Link href={item.href} prefetch>
                                {item.icon && <item.icon />}
                                <span>{item.title}</span>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                ))}

                {upcoming.map((item) => (
                    <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                            aria-disabled
                            tooltip={{
                                children: `${item.title} (coming soon)`,
                            }}
                            className="cursor-default opacity-60 hover:bg-transparent hover:text-sidebar-foreground"
                        >
                            <item.icon />
                            <span>{item.title}</span>
                        </SidebarMenuButton>
                        <SidebarMenuBadge className="rounded-full bg-white/10 px-2 text-[9px] font-semibold tracking-wider text-sidebar-foreground uppercase">
                            Soon
                        </SidebarMenuBadge>
                    </SidebarMenuItem>
                ))}
            </SidebarMenu>
        </SidebarGroup>
    );
}
