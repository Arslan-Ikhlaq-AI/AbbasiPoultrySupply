import AppLogoIcon from '@/components/app-logo-icon';
import { cn } from '@/lib/utils';

/** The words beside the bird in the logo. */
const BRAND = { name: 'Abbasi', tagline: 'Poultry Services' };

/**
 * The logo with the name beside it, sized by the font size. The white one is for
 * navy surfaces; the navy one turns white by itself in dark mode.
 */
export default function AppLogo({
    tone = 'navy',
    className,
}: {
    tone?: 'navy' | 'white';
    className?: string;
}) {
    return (
        // Always left to right, so the lines stay behind the bird in Urdu too.
        <span
            dir="ltr"
            className={cn(
                'inline-flex items-center gap-[0.5em] font-logo',
                tone === 'navy'
                    ? 'text-brand-logo dark:text-white dark:[--logo-bird:var(--color-brand-logo)]'
                    : 'text-white [--logo-bird:var(--color-brand-logo)]',
                className,
            )}
        >
            <AppLogoIcon className="h-[2.6em] w-auto shrink-0 overflow-visible group-data-[collapsible=icon]:h-9" />
            <span className="flex flex-col text-start whitespace-nowrap group-data-[collapsible=icon]:hidden">
                <span className="leading-none font-extrabold tracking-[-0.035em]">
                    {BRAND.name}
                </span>
                <span
                    className={cn(
                        'mt-[0.4em] text-[0.52em] leading-none font-semibold',
                        tone === 'navy'
                            ? 'text-muted-foreground'
                            : 'text-white/75',
                    )}
                >
                    {BRAND.tagline}
                </span>
            </span>
        </span>
    );
}
