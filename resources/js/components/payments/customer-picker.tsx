import { router } from '@inertiajs/react';
import { Search, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BalanceLabel } from '@/components/customers/customer-marks';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { t } from '@/lib/i18n';

export type CustomerOption = {
    id: number;
    name: string;
    phone_display: string;
    area: string | null;
    balance: number;
};

/**
 * "Who is paying?": search every active customer and pick one. The list is
 * only fetched the first time the dialog opens.
 */
export function CustomerPickerDialog({
    open,
    onOpenChange,
    customers,
    onPick,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** undefined until loaded. */
    customers: CustomerOption[] | undefined;
    onPick: (customer: CustomerOption) => void;
}) {
    const [query, setQuery] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (open && customers === undefined) {
            router.reload({
                only: ['customerOptions'],
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            });
        }
    }, [open, customers]);

    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const list = (customers ?? []).filter(
        (c) =>
            q === '' ||
            c.name.toLowerCase().includes(q) ||
            (c.area ?? '').toLowerCase().includes(q) ||
            (digits.length >= 3 &&
                c.phone_display.replace(/\D/g, '').includes(digits)),
    );

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                onOpenChange(next);
                setQuery('');
            }}
        >
            <DialogContent className="max-h-[92svh] overflow-hidden sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="text-xl">
                        {t('Who is paying?')}
                    </DialogTitle>
                    <DialogDescription>
                        {t('Find the customer by name, area or phone.')}
                    </DialogDescription>
                </DialogHeader>

                <div className="relative">
                    <Search
                        className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <Input
                        type="search"
                        autoFocus
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t('Find a customer: name or phone')}
                        aria-label={t('Find a customer: name or phone')}
                        className="h-12 rounded-xl ps-11 text-base md:text-base"
                    />
                </div>

                <div className="-mx-6 max-h-[55svh] overflow-y-auto border-t">
                    {loading || customers === undefined ? (
                        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                            <Spinner />
                            {t('Loading customers…')}
                        </p>
                    ) : list.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            {t('No customer found')}
                        </p>
                    ) : (
                        <ul className="divide-y">
                            {list.slice(0, 100).map((c) => (
                                <li key={c.id}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onPick(c);
                                            setQuery('');
                                        }}
                                        className="flex w-full items-center gap-3 px-6 py-3 text-start transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                                    >
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-orange/10 text-brand-orange">
                                            <UserRound
                                                className="size-5"
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-bold">
                                                {c.name}
                                            </span>
                                            <span className="block truncate text-xs text-muted-foreground">
                                                <bdi dir="ltr">
                                                    {c.phone_display}
                                                </bdi>
                                                {c.area && ` · ${c.area}`}
                                            </span>
                                        </span>
                                        <BalanceLabel
                                            balance={c.balance}
                                            className="text-sm"
                                        />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
