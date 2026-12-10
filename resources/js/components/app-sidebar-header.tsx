import { useEffect, useState } from 'react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { LanguageSwitch } from '@/components/language-switch';
import { SidebarToggle } from '@/components/sidebar-toggle';
import { ThemeToggle } from '@/components/theme-toggle';
import { UserMenu } from '@/components/user-menu';
import { cn } from '@/lib/utils';
import type { BreadcrumbItem as BreadcrumbItemType } from '@/types';

/** Top bar on every page: menu button and page name, then language, theme and the signed-in person. */
export function AppSidebarHeader({
    breadcrumbs = [],
}: {
    breadcrumbs?: BreadcrumbItemType[];
}) {
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const update = () => setScrolled(window.scrollY > 4);

        update();
        window.addEventListener('scroll', update, { passive: true });

        return () => window.removeEventListener('scroll', update);
    }, []);

    return (
        <header
            className={cn(
                'sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-card/85 px-3 backdrop-blur-md transition-shadow duration-300 sm:px-4 lg:px-6 print:hidden',
                scrolled && 'shadow-[0_8px_24px_-16px_rgba(11,21,48,0.35)]',
            )}
        >
            <SidebarToggle />
            <div className="min-w-0 flex-1">
                <Breadcrumbs breadcrumbs={breadcrumbs} />
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
                <LanguageSwitch />
                <ThemeToggle />
                <span
                    aria-hidden="true"
                    className="hidden h-7 w-px bg-border md:block"
                />
                <UserMenu />
            </div>
        </header>
    );
}
