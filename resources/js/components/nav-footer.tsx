import { Link, usePage } from '@inertiajs/react';
import { ChevronsUpDown, Settings } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    SidebarFooter,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    useSidebar,
} from '@/components/ui/sidebar';
import { roleLabel, UserMenuContent } from '@/components/user-menu-content';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { useInitials } from '@/hooks/use-initials';
import { isRtl, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { edit as editProfile } from '@/routes/profile';

/** Bottom of the menu: settings, then who is signed in (opens their account menu). */
export function NavFooter() {
    const { user } = usePage().props.auth;
    const { isCurrentUrl } = useCurrentUrl();
    const { state, isMobile } = useSidebar();
    const getInitials = useInitials();
    const onSettings = isCurrentUrl('/settings', undefined, true);

    return (
        <SidebarFooter className="gap-2 border-t border-white/[0.1] p-3 group-data-[collapsible=icon]:px-2">
            <SidebarMenu>
                <SidebarMenuItem>
                    <SidebarMenuButton
                        asChild
                        isActive={onSettings}
                        tooltip={{ children: t('Settings') }}
                        className={cn(
                            'h-10 gap-3 rounded-lg px-3 text-[14.5px] font-medium text-sidebar-foreground transition-colors duration-200 hover:bg-white/[0.08] hover:text-white',
                            '[&>svg]:size-[19px] [&>svg]:opacity-75 [&>svg]:transition-transform [&>svg]:duration-500 hover:[&>svg]:rotate-90 hover:[&>svg]:opacity-100',
                            'data-[active=true]:bg-white/[0.14] data-[active=true]:font-semibold data-[active=true]:text-white data-[active=true]:[&>svg]:text-brand-orange data-[active=true]:[&>svg]:opacity-100',
                            'group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden',
                        )}
                    >
                        <Link href={editProfile()} prefetch>
                            <Settings />
                            <span>{t('Settings')}</span>
                        </Link>
                    </SidebarMenuButton>
                </SidebarMenuItem>
            </SidebarMenu>

            {user && (
                <DropdownMenu>
                    <DropdownMenuTrigger
                        className="group flex w-full items-center gap-3 rounded-xl bg-white/[0.06] p-2 text-start ring-1 ring-white/[0.08] transition-colors duration-200 outline-none ring-inset group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-1 group-data-[collapsible=icon]:ring-0 hover:bg-white/[0.1] focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[state=open]:bg-white/[0.12]"
                        aria-label={user.name}
                    >
                        <Avatar className="size-9 shrink-0 rounded-full ring-2 ring-brand-orange/40">
                            <AvatarImage src={user.avatar} alt="" />
                            <AvatarFallback className="rounded-full bg-gradient-to-br from-brand-orange to-brand-gold text-sm font-bold text-brand-navy-deep">
                                {getInitials(user.name)}
                            </AvatarFallback>
                        </Avatar>
                        <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
                            <span className="truncate text-[14px] font-semibold text-white">
                                {user.name}
                            </span>
                            <span className="truncate text-[12px] text-sidebar-foreground/70">
                                {roleLabel(user.role)}
                            </span>
                        </span>
                        <ChevronsUpDown className="size-4 shrink-0 text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        side={
                            state === 'collapsed' && !isMobile
                                ? isRtl
                                    ? 'left'
                                    : 'right'
                                : 'top'
                        }
                        align="end"
                        sideOffset={10}
                        className="w-64 rounded-2xl p-1.5 shadow-xl"
                    >
                        <UserMenuContent user={user} />
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </SidebarFooter>
    );
}
