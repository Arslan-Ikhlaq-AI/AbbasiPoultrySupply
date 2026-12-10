import { useState } from 'react';
import { changeLocale, locale, LOCALES, t } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** English / Urdu. The marker slides over at once; the page reloads behind it. */
export function LanguageSwitch({ className }: { className?: string }) {
    const [chosen, setChosen] = useState<Locale>(locale);

    return (
        <div
            role="group"
            aria-label={t('Language')}
            className={cn(
                'relative grid h-10 shrink-0 grid-cols-2 rounded-full border bg-muted p-1',
                className,
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    'absolute inset-y-1 w-[calc(50%-0.25rem)] rounded-full bg-primary shadow-sm transition-[inset-inline-start] duration-300 ease-out',
                    chosen === 'en' ? 'start-1' : 'start-1/2',
                )}
            />
            {LOCALES.map((option) => (
                <button
                    key={option.code}
                    type="button"
                    lang={option.code}
                    aria-label={option.label}
                    aria-pressed={chosen === option.code}
                    onClick={() => {
                        setChosen(option.code);
                        changeLocale(option.code);
                    }}
                    className={cn(
                        'relative min-w-9 rounded-full px-2 text-xs leading-none font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-w-11 sm:px-2.5',
                        chosen === option.code
                            ? 'text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {option.short}
                </button>
            ))}
        </div>
    );
}
