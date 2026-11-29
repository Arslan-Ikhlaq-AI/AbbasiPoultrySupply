import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Panel({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <section
            className={cn(
                'flex min-w-0 flex-col rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_rgba(11,21,48,0.04),0_8px_24px_-12px_rgba(11,21,48,0.08)]',
                className,
            )}
        >
            {children}
        </section>
    );
}

export function PanelHeader({
    title,
    description,
    action,
}: {
    title: string;
    description?: ReactNode;
    action?: ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
            <div className="min-w-0">
                <h2 className="text-base font-bold">{title}</h2>
                {description && (
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {description}
                    </p>
                )}
            </div>
            {action}
        </header>
    );
}
