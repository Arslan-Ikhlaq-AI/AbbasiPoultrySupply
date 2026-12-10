import { Link, router } from '@inertiajs/react';
import { LogOut, Palette, ShieldCheck, UserRound } from 'lucide-react';
import {
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { UserInfo } from '@/components/user-info';
import { useMobileNavigation } from '@/hooks/use-mobile-navigation';
import { t } from '@/lib/i18n';
import { logout } from '@/routes';
import { edit as editAppearance } from '@/routes/appearance';
import { edit } from '@/routes/profile';
import { edit as editSecurity } from '@/routes/security';
import type { User, UserRole } from '@/types';

type Props = {
    user: User;
};

const roleLabels: Record<UserRole, string> = {
    admin: t('Owner / Admin'),
    manager: t('Manager'),
    accountant: t('Accountant (Munshi)'),
    driver: t('Driver'),
};

export function roleLabel(role: UserRole): string {
    return roleLabels[role];
}

const links = [
    { title: t('My profile'), href: edit(), icon: UserRound },
    {
        title: t('Password & security'),
        href: editSecurity(),
        icon: ShieldCheck,
    },
    { title: t('Appearance'), href: editAppearance(), icon: Palette },
];

const itemClass =
    'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 font-semibold';

export function UserMenuContent({ user }: Props) {
    const cleanup = useMobileNavigation();

    const handleLogout = () => {
        cleanup();
        router.flushAll();
    };

    return (
        <>
            <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-3 rounded-xl bg-muted/70 p-3 text-start text-sm">
                    <UserInfo user={user} showEmail={true} />
                </div>
            </DropdownMenuLabel>
            <DropdownMenuGroup className="mt-1.5">
                {links.map((link) => (
                    <DropdownMenuItem key={link.title} asChild>
                        <Link
                            className={itemClass}
                            href={link.href}
                            onClick={cleanup}
                        >
                            <link.icon className="size-4.5" />
                            {link.title}
                        </Link>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild variant="destructive">
                <Link
                    className={itemClass}
                    href={logout()}
                    as="button"
                    onClick={handleLogout}
                    data-test="logout-button"
                >
                    <LogOut className="size-4.5 rtl:-scale-x-100" />
                    {t('Log out')}
                </Link>
            </DropdownMenuItem>
        </>
    );
}
