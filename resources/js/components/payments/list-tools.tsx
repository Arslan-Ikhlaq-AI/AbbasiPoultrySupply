import { Link, router } from '@inertiajs/react';
import {
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Search,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types/app';

/**
 * A search box that reloads the page with ?q=… a moment after typing stops,
 * keeping the other filters. Enter searches at once.
 */
export function SearchBox({
    value,
    url,
    placeholder,
    className,
}: {
    value: string;
    /** The page's address with this search (and page 1). */
    url: (q: string) => string;
    placeholder: string;
    className?: string;
}) {
    const [q, setQ] = useState(value);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const go = (next: string) => {
        if (timer.current) {
            clearTimeout(timer.current);
        }

        if (next.trim() === value) {
            return;
        }

        router.get(
            url(next.trim()),
            {},
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    useEffect(
        () => () => {
            if (timer.current) {
                clearTimeout(timer.current);
            }
        },
        [],
    );

    return (
        <form
            role="search"
            onSubmit={(e) => {
                e.preventDefault();
                go(q);
            }}
            className={cn('relative min-w-0', className)}
        >
            <Search
                className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
            />
            <Input
                type="search"
                value={q}
                onChange={(e) => {
                    const next = e.target.value;
                    setQ(next);

                    if (timer.current) {
                        clearTimeout(timer.current);
                    }

                    timer.current = setTimeout(() => go(next), 450);
                }}
                placeholder={placeholder}
                aria-label={placeholder}
                className="h-11 rounded-xl ps-11 pe-10 text-base md:text-sm"
            />
            {q !== '' && (
                <button
                    type="button"
                    onClick={() => {
                        setQ('');
                        go('');
                    }}
                    className="absolute end-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only">{t('Clear search')}</span>
                </button>
            )}
        </form>
    );
}

/** "Showing 1–25 of 140" with previous / next page links. */
export function Pager({
    page,
    noun,
}: {
    page: Paginated<unknown>;
    /** What is being counted, e.g. "payments". */
    noun: string;
}) {
    const { meta, links } = page;

    if (meta.total === 0) {
        return null;
    }

    const button =
        'inline-flex h-10 items-center gap-1 rounded-xl border bg-card px-3 text-sm font-semibold transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';
    const disabled =
        'inline-flex h-10 items-center gap-1 rounded-xl border px-3 text-sm font-semibold text-muted-foreground/50';

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6 print:hidden">
            <p className="text-sm text-muted-foreground tabular-nums">
                {t('Showing :from–:to of :total :noun', {
                    from: meta.from ?? 0,
                    to: meta.to ?? 0,
                    total: meta.total,
                    noun,
                })}
            </p>
            {meta.last_page > 1 && (
                <div className="flex items-center gap-2">
                    {links.prev ? (
                        <Link
                            href={links.prev}
                            preserveScroll={false}
                            className={button}
                        >
                            <ChevronLeft
                                className="size-4 rtl:rotate-180"
                                aria-hidden="true"
                            />
                            {t('Previous')}
                        </Link>
                    ) : (
                        <span className={disabled} aria-disabled="true">
                            <ChevronLeft
                                className="size-4 rtl:rotate-180"
                                aria-hidden="true"
                            />
                            {t('Previous')}
                        </span>
                    )}
                    <span className="px-1 text-sm font-semibold tabular-nums">
                        {t('Page :page of :pages', {
                            page: meta.current_page,
                            pages: meta.last_page,
                        })}
                    </span>
                    {links.next ? (
                        <Link href={links.next} className={button}>
                            {t('Next')}
                            <ChevronRight
                                className="size-4 rtl:rotate-180"
                                aria-hidden="true"
                            />
                        </Link>
                    ) : (
                        <span className={disabled} aria-disabled="true">
                            {t('Next')}
                            <ChevronRight
                                className="size-4 rtl:rotate-180"
                                aria-hidden="true"
                            />
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

/** A row of filter chips: one is chosen, each with an optional count. */
export function FilterChips<T extends string>({
    label,
    value,
    options,
    href,
}: {
    label: string;
    value: T;
    options: { value: T; label: string; count?: number; tone?: string }[];
    href: (value: T) => string;
}) {
    return (
        <div
            role="group"
            aria-label={label}
            className="flex flex-wrap items-center gap-2"
        >
            {options.map((o) => {
                const active = o.value === value;

                return (
                    <Link
                        key={o.value}
                        href={href(o.value)}
                        preserveScroll
                        preserveState
                        aria-pressed={active}
                        className={cn(
                            'inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                            active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                    >
                        {o.tone && (
                            <span
                                className={cn('size-2 rounded-full', o.tone)}
                                aria-hidden="true"
                            />
                        )}
                        {o.label}
                        {o.count !== undefined && (
                            <span
                                className={cn(
                                    'rounded-md px-1.5 text-xs tabular-nums',
                                    active
                                        ? 'bg-white/20'
                                        : 'bg-muted text-muted-foreground',
                                )}
                            >
                                {o.count}
                            </span>
                        )}
                    </Link>
                );
            })}
        </div>
    );
}

/** A date filter with its label; null = any date. */
export function DateBox({
    label,
    value,
    min,
    max,
    onChange,
}: {
    label: string;
    value: string | null;
    min?: string;
    max?: string;
    onChange: (value: string | null) => void;
}) {
    return (
        <label className="grid min-w-0 basis-40 gap-1 text-xs font-semibold text-muted-foreground">
            <span className="flex items-center gap-1">
                <CalendarDays className="size-3.5" aria-hidden="true" />
                {label}
            </span>
            <Input
                type="date"
                value={value ?? ''}
                min={min}
                max={max}
                onChange={(e) => onChange(e.target.value || null)}
                className="h-11 rounded-xl text-foreground"
            />
        </label>
    );
}
