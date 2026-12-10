import { useSidebar } from '@/components/ui/sidebar';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const line = 'transition-transform duration-300 ease-out';

/** Opens and closes the menu. Three bars that turn into an arrow while it is open. */
export function SidebarToggle({ className }: { className?: string }) {
    const { toggleSidebar, state, isMobile } = useSidebar();
    const open = !isMobile && state === 'expanded';
    const label = open ? t('Close menu') : t('Open menu');

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-label={label}
                    aria-expanded={open}
                    className={cn(
                        'group flex size-10 shrink-0 items-center justify-center rounded-xl border bg-card text-foreground shadow-xs transition-all duration-200 outline-none hover:border-brand-orange/50 hover:bg-brand-orange/10 hover:text-brand-orange focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-95',
                        className,
                    )}
                >
                    <svg
                        viewBox="0 0 20 20"
                        className="size-5 rtl:-scale-x-100"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        aria-hidden="true"
                    >
                        <path
                            d="M3 5h14"
                            className={line}
                            style={{
                                transformOrigin: '3px 5px',
                                transform: open
                                    ? 'translateY(5px) rotate(-45deg) scaleX(0.5)'
                                    : undefined,
                            }}
                        />
                        <path d="M3 10h14" />
                        <path
                            d="M3 15h14"
                            className={line}
                            style={{
                                transformOrigin: '3px 15px',
                                transform: open
                                    ? 'translateY(-5px) rotate(45deg) scaleX(0.5)'
                                    : undefined,
                            }}
                        />
                    </svg>
                </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{label}</TooltipContent>
        </Tooltip>
    );
}
