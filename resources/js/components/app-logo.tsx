import AppLogoIcon from '@/components/app-logo-icon';

/** The name shown beside the logo in the menu and the top bar. */
const BRAND = { name: 'Abbasi', tagline: 'Poultry Services' };

export default function AppLogo() {
    return (
        <>
            <div className="flex aspect-square size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-md ring-1 shadow-black/25 ring-white/25">
                <AppLogoIcon
                    className="size-9 object-cover"
                    alt={`${BRAND.name} ${BRAND.tagline}`}
                />
            </div>
            <div className="grid min-w-0 flex-1 gap-0.5 text-start leading-none">
                <span className="truncate text-[17px] font-bold tracking-tight text-sidebar-accent-foreground">
                    {BRAND.name}
                </span>
                <span className="truncate text-[11px] font-semibold tracking-[0.16em] text-brand-gold uppercase">
                    {BRAND.tagline}
                </span>
            </div>
        </>
    );
}
