import type { LucideIcon } from "lucide-react";
import { CheckCircle2, CircleOff, Pencil, Search, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Pill } from "@/components/app";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/*
| Building blocks shared by the Configuration lists (drivers, vehicles):
| a row of headline numbers, a search + filter bar, and the row parts.
*/

export type Stat = {
    label: string;
    value: string | number;
    icon: LucideIcon;
    hint?: string;
    tone?: "brand" | "good" | "info" | "warning";
};

const statTones: Record<NonNullable<Stat["tone"]>, string> = {
    brand: "bg-brand-orange/10 text-brand-orange",
    good: "bg-status-good/12 text-status-good-text",
    info: "bg-brand-blue/10 text-brand-blue dark:text-blue-300",
    warning: "bg-status-warning/15 text-status-warning-text",
};

/** Headline numbers in one band of cards. */
export function StatStrip({ stats }: { stats: Stat[] }) {
    return (
        <section
            aria-label={t("Summary")}
            className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border shadow-card lg:grid-cols-4"
        >
            {stats.map((stat) => (
                <div
                    key={stat.label}
                    className="flex min-w-0 items-center gap-3 bg-card px-4 py-4 sm:px-5"
                >
                    <span
                        className={cn(
                            "flex size-11 shrink-0 items-center justify-center rounded-xl",
                            statTones[stat.tone ?? "brand"],
                        )}
                    >
                        <stat.icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-muted-foreground">
                            {stat.label}
                        </p>
                        <p className="text-xl leading-tight font-bold tabular-nums sm:text-2xl">
                            {stat.value}
                        </p>
                        {stat.hint && (
                            <p className="truncate text-[11px] text-muted-foreground">
                                {stat.hint}
                            </p>
                        )}
                    </div>
                </div>
            ))}
        </section>
    );
}

/** Search box on one side, filter tabs on the other. */
export function ListToolbar<T extends string>({
    search,
    onSearch,
    placeholder,
    filter,
    onFilter,
    filters,
}: {
    search: string;
    onSearch: (value: string) => void;
    placeholder: string;
    filter: T;
    onFilter: (value: T) => void;
    filters: { value: T; label: string; count: number }[];
}) {
    return (
        <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="relative w-full sm:max-w-xs">
                <Search
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                />
                <Input
                    type="search"
                    value={search}
                    onChange={(e) => onSearch(e.target.value)}
                    placeholder={placeholder}
                    aria-label={placeholder}
                    className="h-10 rounded-xl ps-9"
                />
            </div>
            <div
                role="radiogroup"
                aria-label={t("Show")}
                className="flex h-10 items-center gap-0.5 overflow-x-auto rounded-xl bg-muted p-1"
            >
                {filters.map((f) => {
                    const selected = f.value === filter;

                    return (
                        <button
                            key={f.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => onFilter(f.value)}
                            className={cn(
                                "flex h-full items-center gap-1.5 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                                selected
                                    ? "bg-card text-foreground shadow-sm"
                                    : "text-muted-foreground hover:text-foreground",
                            )}
                        >
                            {f.label}
                            <span className="rounded-full bg-background/70 px-1.5 text-[11px] font-bold text-muted-foreground tabular-nums">
                                {f.count}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

export function AddButton({
    onClick,
    children,
}: {
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <Button
            onClick={onClick}
            className="h-11 rounded-xl px-5 font-bold shadow-md shadow-primary/20"
        >
            {children}
        </Button>
    );
}

export function RowIcon({
    icon: Icon,
    active,
}: {
    icon: LucideIcon;
    active: boolean;
}) {
    return (
        <span
            className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-xl",
                active
                    ? "bg-brand-orange/10 text-brand-orange"
                    : "bg-muted text-muted-foreground",
            )}
        >
            <Icon className="size-5" aria-hidden="true" />
        </span>
    );
}

export function ActivePill({
    active,
    on,
    off,
}: {
    active: boolean;
    on: string;
    off: string;
}) {
    return active ? (
        <Pill tone="good" icon={CheckCircle2}>
            {on}
        </Pill>
    ) : (
        <Pill tone="muted" icon={CircleOff}>
            {off}
        </Pill>
    );
}

export function RowActions({
    name,
    onEdit,
    onDelete,
}: {
    name: string;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <>
            <Button
                variant="outline"
                onClick={onEdit}
                className="h-10 rounded-xl px-3 font-semibold"
                aria-label={t("Change :name", { name })}
            >
                <Pencil />
                {t("Change")}
            </Button>
            <Button
                variant="outline"
                size="icon"
                onClick={onDelete}
                className="size-10 rounded-xl text-destructive hover:text-destructive"
                aria-label={t("Delete :name", { name })}
                title={t("Delete")}
            >
                <Trash2 />
            </Button>
        </>
    );
}

/** Shown when a search or filter leaves nothing. */
export function NoMatches({ onClear }: { onClear: () => void }) {
    return (
        <div className="flex flex-col items-center px-6 py-12 text-center">
            <Search
                className="size-8 text-muted-foreground/60"
                aria-hidden="true"
            />
            <p className="mt-3 font-bold">{t("Nothing matches")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
                {t("Try another name, or show everything.")}
            </p>
            <Button
                variant="outline"
                onClick={onClear}
                className="mt-4 h-10 rounded-xl"
            >
                {t("Show all")}
            </Button>
        </div>
    );
}

/** Lower-case text to search in. */
export function matches(
    query: string,
    ...fields: (string | null | undefined)[]
) {
    const q = query.trim().toLowerCase();

    return q === "" || fields.some((f) => (f ?? "").toLowerCase().includes(q));
}
