import { Check, Search, UserRound, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import type { CustomerOption } from '@/types/app';

/** What the picker needs to know about a customer. */
type PickerCustomer = Pick<
    CustomerOption,
    'id' | 'name' | 'phone_display' | 'area'
>;

/**
 * Find a customer by typing part of the name or phone number, then tap it.
 * Submits the chosen id as a hidden form field.
 */
export function CustomerPicker<C extends PickerCustomer>({
    customers,
    name = 'customer_id',
    defaultId,
    onChange,
    autoFocus = true,
    emptyText,
}: {
    customers: C[];
    name?: string;
    defaultId?: number;
    /** Told about the chosen customer (null when cleared). */
    onChange?: (customer: C | null) => void;
    autoFocus?: boolean;
    /** Shown when the search finds nobody. */
    emptyText?: string;
}) {
    const [selectedId, setSelected] = useState<number | null>(
        defaultId ?? null,
    );
    const setSelectedId = (id: number | null) => {
        setSelected(id);
        onChange?.(customers.find((c) => c.id === id) ?? null);
    };
    const [query, setQuery] = useState('');

    const selected = customers.find((c) => c.id === selectedId) ?? null;

    const matches = useMemo(() => {
        const q = query.trim().toLowerCase();
        const digits = q.replace(/\D/g, '');

        return customers
            .filter(
                (c) =>
                    q === '' ||
                    c.name.toLowerCase().includes(q) ||
                    (c.area ?? '').toLowerCase().includes(q) ||
                    (digits.length >= 3 &&
                        c.phone_display.replace(/\D/g, '').includes(digits)),
            )
            .slice(0, 6);
    }, [customers, query]);

    if (selected) {
        return (
            <div className="flex items-center gap-3 rounded-xl border-2 border-status-good/40 bg-status-good/[0.06] p-3">
                <input type="hidden" name={name} value={selected.id} />
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-status-good text-white">
                    <Check className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{selected.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                        <bdi dir="ltr">{selected.phone_display}</bdi>
                        {selected.area && ` · ${selected.area}`}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-muted"
                >
                    <X className="size-4" />
                    {t('Change')}
                </button>
            </div>
        );
    }

    return (
        <div className="grid gap-2">
            <div className="relative">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('Type a name or phone number')}
                    className="h-12 ps-10 text-base"
                    aria-label={t('Find a customer')}
                    autoFocus={autoFocus}
                />
            </div>
            <ul className="grid max-h-56 gap-1.5 overflow-y-auto">
                {matches.map((c) => (
                    <li key={c.id}>
                        <button
                            type="button"
                            onClick={() => setSelectedId(c.id)}
                            className="flex w-full items-center gap-3 rounded-xl border bg-card p-2.5 text-start hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                <UserRound className="size-4" />
                            </span>
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold">
                                    {c.name}
                                </span>
                                <span className="block truncate text-xs text-muted-foreground">
                                    <bdi dir="ltr">{c.phone_display}</bdi>
                                    {c.area && ` · ${c.area}`}
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
                {matches.length === 0 && (
                    <li className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
                        {emptyText ??
                            t(
                                'No customer found. Add the customer first on the Customers page.',
                            )}
                    </li>
                )}
            </ul>
        </div>
    );
}
