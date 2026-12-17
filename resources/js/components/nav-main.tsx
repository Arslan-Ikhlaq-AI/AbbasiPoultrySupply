import { Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    useSidebar,
} from '@/components/ui/sidebar';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { cn } from '@/lib/utils';
import type { NavItem } from '@/types';

/** A heading in the menu that opens to show its pages. */
export type NavGroup = {
    title: string;
    icon: LucideIcon;
    items: NavItem[];
};

/* A quiet row: soft text, the icon a little dimmer, brightening on hover. */
const itemClass = cn(
    'relative h-10 gap-3 rounded-lg px-3 text-[14.5px] font-medium text-sidebar-foreground',
    'transition-[background-color,color,padding,width,height] duration-200',
    'hover:bg-white/[0.08] hover:text-white active:bg-white/[0.1]',
    '[&>svg]:size-[19px] [&>svg]:opacity-75 [&>svg]:transition-[opacity,color,rotate] [&>svg]:duration-200 hover:[&>svg]:opacity-100',
    'group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden',
);

/* The open page: a soft lift with an orange bar at the start and an orange icon. */
const activeClass = cn(
    'data-[active=true]:bg-white/[0.14] data-[active=true]:font-semibold data-[active=true]:text-white',
    'data-[active=true]:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_8px_20px_-12px_rgb(0_0_0/0.45)]',
    'data-[active=true]:[&>svg]:text-brand-orange data-[active=true]:[&>svg]:opacity-100',
    "before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-e-full before:bg-gradient-to-b before:from-brand-gold before:to-brand-orange before:opacity-0 before:transition-opacity before:duration-200 before:content-['']",
    'group-data-[collapsible=icon]:before:hidden data-[active=true]:before:opacity-100',
);

/* A page inside an open heading, hanging off a thin guide line. */
const subItemClass = cn(
    'h-9 translate-x-0 rounded-lg px-3 text-[14px] font-medium text-sidebar-foreground/80',
    'transition-colors duration-200 hover:bg-white/[0.07] hover:text-white active:bg-white/[0.1]',
    'data-[active=true]:bg-white/[0.12] data-[active=true]:font-semibold data-[active=true]:text-white',
);

const labelClass =
    "mb-1 h-7 gap-3 px-3 text-[11.5px] font-semibold tracking-[0.14em] text-sidebar-foreground/60 uppercase after:h-px after:flex-1 after:bg-gradient-to-r after:from-white/[0.14] after:to-transparent after:content-[''] rtl:after:bg-gradient-to-l";

function isItemActive(
    item: NavItem,
    isCurrentUrl: ReturnType<typeof useCurrentUrl>['isCurrentUrl'],
) {
    return item.isActive ?? isCurrentUrl(item.href);
}

/** A labelled list of single links (e.g. Overview → Dashboard). */
export function NavMain({
    label,
    items = [],
}: {
    label?: string;
    items?: NavItem[];
}) {
    const { isCurrentUrl } = useCurrentUrl();

    return (
        <SidebarGroup className="px-3 py-0">
            {label && (
                <SidebarGroupLabel className={labelClass}>
                    {label}
                </SidebarGroupLabel>
            )}
            <SidebarMenu className="gap-0.5">
                {items.map((item) => (
                    <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                            asChild
                            isActive={isItemActive(item, isCurrentUrl)}
                            tooltip={{ children: item.title }}
                            className={cn(itemClass, activeClass)}
                        >
                            <Link href={item.href} prefetch>
                                {item.icon && <item.icon />}
                                <span>{item.title}</span>
                                {Boolean(item.badge) && (
                                    <span className="ms-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand-orange px-1.5 text-[11px] font-bold text-black tabular-nums">
                                        {item.badge}
                                    </span>
                                )}
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                ))}
            </SidebarMenu>
        </SidebarGroup>
    );
}

/** A labelled list of headings that each open to show their pages. */
export function NavGroups({
    label,
    groups,
}: {
    label?: string;
    groups: NavGroup[];
}) {
    return (
        <SidebarGroup className="px-3 py-0">
            {label && (
                <SidebarGroupLabel className={labelClass}>
                    {label}
                </SidebarGroupLabel>
            )}
            <SidebarMenu className="gap-0.5">
                {groups.map((group) => (
                    <NavGroupItem key={group.title} group={group} />
                ))}
            </SidebarMenu>
        </SidebarGroup>
    );
}

function NavGroupItem({ group }: { group: NavGroup }) {
    const { isCurrentUrl } = useCurrentUrl();
    const { state, isMobile } = useSidebar();
    const hasActive = group.items.some((item) =>
        isItemActive(item, isCurrentUrl),
    );
    const [open, setOpen] = useState(hasActive);

    // Opening a page from elsewhere (e.g. the dashboard) opens its heading too.
    useEffect(() => {
        if (hasActive) {
            setOpen(true);
        }
    }, [hasActive]);

    // Folded down to icons there is no room for sub-pages: the icon goes to the first one.
    if (state === 'collapsed' && !isMobile) {
        return (
            <SidebarMenuItem>
                <SidebarMenuButton
                    asChild
                    isActive={hasActive}
                    tooltip={{ children: group.title }}
                    className={cn(itemClass, activeClass)}
                >
                    <Link href={group.items[0].href} prefetch>
                        <group.icon />
                        <span>{group.title}</span>
                    </Link>
                </SidebarMenuButton>
            </SidebarMenuItem>
        );
    }

    return (
        <Collapsible asChild open={open} onOpenChange={setOpen}>
            <SidebarMenuItem className="group/collapsible">
                <CollapsibleTrigger asChild>
                    <SidebarMenuButton
                        className={cn(
                            itemClass,
                            hasActive &&
                                'text-white [&>svg:first-child]:text-brand-orange [&>svg:first-child]:opacity-100',
                        )}
                    >
                        <group.icon />
                        <span>{group.title}</span>
                        <ChevronDown className="ms-auto size-4! -rotate-90 opacity-50! group-data-[state=open]/collapsible:rotate-0! rtl:rotate-90" />
                    </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
                    <SidebarMenuSub className="relative mx-0 ms-[21px] translate-x-0 gap-0.5 border-0 py-1 ps-3 pe-0 before:absolute before:inset-y-1.5 before:start-0 before:w-px before:bg-white/[0.14] before:content-['']">
                        {group.items.map((item) => {
                            const active = isItemActive(item, isCurrentUrl);

                            return (
                                <SidebarMenuSubItem
                                    key={item.title}
                                    className={cn(
                                        "before:absolute before:inset-y-2 before:-start-[12.5px] before:w-[2px] before:rounded-full before:bg-brand-orange before:opacity-0 before:transition-opacity before:duration-200 before:content-['']",
                                        active && 'before:opacity-100',
                                    )}
                                >
                                    <SidebarMenuSubButton
                                        asChild
                                        isActive={active}
                                        className={subItemClass}
                                    >
                                        <Link href={item.href} prefetch>
                                            <span>{item.title}</span>
                                        </Link>
                                    </SidebarMenuSubButton>
                                </SidebarMenuSubItem>
                            );
                        })}
                    </SidebarMenuSub>
                </CollapsibleContent>
            </SidebarMenuItem>
        </Collapsible>
    );
}
