import { Moon, Sun } from 'lucide-react';
import { useAppearance } from '@/hooks/use-appearance';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/*
| Which side is lit is decided by the "dark" class alone, so it is right from
| the first paint. "Same as the device" stays under Settings > Appearance.
*/
export function ThemeToggle({ className }: { className?: string }) {
    const { updateAppearance } = useAppearance();

    return (
        <button
            type="button"
            onClick={() =>
                updateAppearance(
                    document.documentElement.classList.contains('dark')
                        ? 'light'
                        : 'dark',
                )
            }
            aria-label={t('Switch between light and dark mode')}
            title={t('Light / dark mode')}
            className={cn(
                'relative inline-flex size-10 shrink-0 items-center justify-center rounded-full border bg-muted text-muted-foreground transition-colors outline-none hover:border-brand-orange/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-[4.5rem] sm:justify-between sm:px-2.5',
                className,
            )}
        >
            <span
                aria-hidden="true"
                className="absolute start-1 top-1/2 hidden size-7.5 -translate-y-1/2 rounded-full bg-card shadow-sm ring-1 ring-border transition-[inset-inline-start] duration-300 ease-out sm:block dark:start-[2.25rem]"
            />
            <Sun className="relative size-4 text-brand-orange transition-colors dark:text-muted-foreground max-sm:dark:hidden" />
            <Moon className="relative hidden size-4 transition-colors sm:block dark:block dark:text-brand-gold" />
        </button>
    );
}
