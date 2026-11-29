import { usePage } from '@inertiajs/react';

import AppLogoIcon from '@/components/app-logo-icon';

export default function AppLogo() {
    const { name } = usePage().props;
    const [first, ...rest] = name.split(' ');

    return (
        <>
            <div className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-white/20">
                <AppLogoIcon className="size-8 object-cover" alt={name} />
            </div>
            <div className="ml-1 grid flex-1 text-left leading-tight">
                <span className="truncate text-[15px] font-extrabold tracking-tight text-sidebar-accent-foreground">
                    {first}
                </span>
                {rest.length > 0 && (
                    <span className="truncate text-[10px] font-semibold tracking-[0.16em] text-brand-gold uppercase">
                        {rest.join(' ')}
                    </span>
                )}
            </div>
        </>
    );
}
