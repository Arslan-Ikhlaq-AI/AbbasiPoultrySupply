import { usePage } from '@inertiajs/react';
import { ChevronDown } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { roleLabel, UserMenuContent } from '@/components/user-menu-content';
import { useInitials } from '@/hooks/use-initials';

/** Who is signed in, with their settings and log out. */
export function UserMenu() {
    const { user } = usePage().props.auth;
    const getInitials = useInitials();

    if (!user) {
        return null;
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                className="group flex h-11 shrink-0 items-center gap-2.5 rounded-full border border-transparent p-1 text-start transition-colors outline-none hover:border-border hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:border-border data-[state=open]:bg-muted md:pe-3"
                data-test="user-menu-button"
                aria-label={user.name}
            >
                <Avatar className="size-9 rounded-full ring-2 ring-brand-orange/25 transition-shadow group-hover:ring-brand-orange/60">
                    <AvatarImage src={user.avatar} alt="" />
                    <AvatarFallback className="rounded-full bg-gradient-to-br from-brand-orange to-brand-gold text-sm font-bold text-brand-navy-deep">
                        {getInitials(user.name)}
                    </AvatarFallback>
                </Avatar>
                <span className="hidden min-w-0 leading-tight md:block">
                    <span className="block max-w-36 truncate text-sm font-bold">
                        {user.name}
                    </span>
                    <span className="block text-[11px] font-medium text-muted-foreground">
                        {roleLabel(user.role)}
                    </span>
                </span>
                <ChevronDown className="hidden size-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180 md:block" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-64 rounded-2xl p-1.5 shadow-xl"
            >
                <UserMenuContent user={user} />
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
