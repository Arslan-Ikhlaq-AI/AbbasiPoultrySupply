import type { ReactNode } from 'react';
import AppLogo from '@/components/app-logo';
import { LanguageSwitch } from '@/components/language-switch';

/**
 * Pages opened from a link by people who do not log in: a vendor's rate
 * form and a customer's order form. Made for a phone: one narrow column.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
    return (
        <div className="min-h-svh bg-muted/40">
            <header className="border-b bg-card">
                <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
                    <AppLogo className="text-[0.95rem]" />
                    <LanguageSwitch />
                </div>
            </header>
            <main className="mx-auto max-w-xl px-4 pt-5 pb-16">{children}</main>
        </div>
    );
}
