import type { ReactNode } from 'react';

export function PageHeader({
    eyebrow,
    title,
    description,
    actions,
}: {
    eyebrow?: string;
    title: string;
    description?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
                {eyebrow && (
                    <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-brand-orange uppercase">
                        <span
                            aria-hidden="true"
                            className="h-0.5 w-6 rounded-full bg-gradient-to-r from-brand-orange to-brand-gold"
                        />
                        {eyebrow}
                    </p>
                )}
                <h1 className="mt-1.5 text-2xl font-extrabold sm:text-3xl">
                    {title}
                </h1>
                {description && (
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                        {description}
                    </p>
                )}
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
    );
}
