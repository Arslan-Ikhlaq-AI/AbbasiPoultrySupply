import { Head } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/page-header';

/**
 * The frame every page uses: browser title, heading, optional action
 * buttons on the right, then the content with consistent spacing.
 */
export function Page({
    title,
    eyebrow,
    description,
    actions,
    children,
}: {
    title: string;
    eyebrow?: string;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <>
            <Head title={title} />
            <div className="page-enter mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
                <PageHeader
                    eyebrow={eyebrow}
                    title={title}
                    description={description}
                    actions={actions}
                />
                {children}
            </div>
        </>
    );
}
