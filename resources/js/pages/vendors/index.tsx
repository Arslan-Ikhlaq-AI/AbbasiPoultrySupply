import { Head } from '@inertiajs/react';
import {
    MapPin,
    MessageCircle,
    Pencil,
    PhoneCall,
    Plus,
    Search,
    Store,
    Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import VendorController from '@/actions/App/Http/Controllers/VendorController';
import { Panel } from '@/components/dashboard/panel';
import { PageHeader } from '@/components/page-header';
import { ConfirmDeleteDialog } from '@/components/purchasing/confirm-delete-dialog';
import { ContactButtons } from '@/components/purchasing/contact-buttons';
import { VendorFormDialog } from '@/components/purchasing/vendor-form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useInitials } from '@/hooks/use-initials';
import { formatDayShort, formatRate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { index as vendorsIndex } from '@/routes/vendors';
import type { Vendor } from '@/types/purchasing';

type Props = {
    vendors: Vendor[];
    today: string;
};

type StatusFilter = 'all' | 'active' | 'inactive';

export default function Vendors({ vendors, today }: Props) {
    const getInitials = useInitials();
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState<StatusFilter>('all');
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<Vendor | null>(null);
    const [deleting, setDeleting] = useState<Vendor | null>(null);

    const activeCount = vendors.filter((v) => v.is_active).length;
    const reportedToday = vendors.filter(
        (v) => v.latest_rate?.date === today,
    ).length;

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        const digits = q.replace(/\D/g, '');

        return vendors.filter((v) => {
            if (status === 'active' && !v.is_active) {
                return false;
            }

            if (status === 'inactive' && v.is_active) {
                return false;
            }

            if (!q) {
                return true;
            }

            return (
                v.name.toLowerCase().includes(q) ||
                (v.contact_person ?? '').toLowerCase().includes(q) ||
                (v.location ?? '').toLowerCase().includes(q) ||
                (digits.length >= 3 &&
                    (v.phone.includes(digits) ||
                        v.phone.includes(digits.replace(/^0/, ''))))
            );
        });
    }, [vendors, query, status]);

    const openCreate = () => {
        setEditing(null);
        setFormOpen(true);
    };

    const openEdit = (vendor: Vendor) => {
        setEditing(vendor);
        setFormOpen(true);
    };

    return (
        <>
            <Head title="Vendors" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
                <PageHeader
                    eyebrow="Purchasing"
                    title="Vendors"
                    description="Farms and suppliers you buy poultry from. A vendor's phone number is also how their WhatsApp rate messages are recognised."
                    actions={
                        <Button
                            onClick={openCreate}
                            className="rounded-lg shadow-md shadow-primary/20"
                        >
                            <Plus />
                            Add vendor
                        </Button>
                    }
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {[
                        { label: 'Total vendors', value: vendors.length },
                        { label: 'Active', value: activeCount },
                        {
                            label: "Sent today's rate",
                            value: `${reportedToday} of ${activeCount}`,
                        },
                    ].map((s) => (
                        <div
                            key={s.label}
                            className="rounded-2xl border bg-card px-5 py-4"
                        >
                            <p className="text-xs font-semibold text-muted-foreground">
                                {s.label}
                            </p>
                            <p className="mt-1 text-2xl font-bold">{s.value}</p>
                        </div>
                    ))}
                </div>

                <Panel>
                    <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4 sm:px-6">
                        <div className="relative min-w-0 flex-1 sm:max-w-xs">
                            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                type="search"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Search name, phone or location"
                                className="h-10 rounded-lg pl-9"
                                aria-label="Search vendors"
                            />
                        </div>
                        <div
                            role="group"
                            aria-label="Filter by status"
                            className="inline-flex rounded-lg bg-muted p-1"
                        >
                            {(['all', 'active', 'inactive'] as const).map(
                                (key) => (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-pressed={status === key}
                                        onClick={() => setStatus(key)}
                                        className={cn(
                                            'rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors',
                                            status === key
                                                ? 'bg-card text-foreground shadow-sm'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {key}
                                    </button>
                                ),
                            )}
                        </div>
                    </div>

                    {vendors.length === 0 ? (
                        <div className="flex flex-col items-center px-6 py-16 text-center">
                            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-orange/10 text-brand-orange">
                                <Store className="size-7" />
                            </span>
                            <h2 className="mt-4 text-lg font-bold">
                                No vendors yet
                            </h2>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                Add the farms you buy from. Then you can record
                                their rates every day, by phone or WhatsApp.
                            </p>
                            <Button onClick={openCreate} className="mt-5">
                                <Plus />
                                Add your first vendor
                            </Button>
                        </div>
                    ) : filtered.length === 0 ? (
                        <p className="px-6 py-12 text-center text-sm text-muted-foreground">
                            No vendors match your search.
                        </p>
                    ) : (
                        <ul className="divide-y">
                            {filtered.map((vendor) => (
                                <li
                                    key={vendor.id}
                                    className={cn(
                                        'grid grid-cols-1 gap-3 px-5 py-4 sm:px-6 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,1fr)_auto] md:items-center md:gap-6',
                                        !vendor.is_active && 'opacity-60',
                                    )}
                                >
                                    {/* Vendor */}
                                    <div className="flex min-w-0 items-center gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-sm font-bold text-brand-gold dark:bg-secondary">
                                            {getInitials(vendor.name)}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="flex items-center gap-2 truncate font-semibold">
                                                {vendor.name}
                                                {!vendor.is_active && (
                                                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                                                        Inactive
                                                    </span>
                                                )}
                                            </p>
                                            <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                                {vendor.contact_person && (
                                                    <span>
                                                        {vendor.contact_person}
                                                    </span>
                                                )}
                                                {vendor.contact_person &&
                                                    vendor.location && (
                                                        <span aria-hidden="true">
                                                            ·
                                                        </span>
                                                    )}
                                                {vendor.location && (
                                                    <span className="inline-flex items-center gap-0.5 truncate">
                                                        <MapPin className="size-3 shrink-0" />
                                                        {vendor.location}
                                                    </span>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Phone */}
                                    <div className="flex items-center justify-between gap-3 md:justify-start">
                                        <span className="text-sm font-medium tabular-nums">
                                            {vendor.phone_display}
                                        </span>
                                        <ContactButtons
                                            phone={vendor.phone}
                                            name={vendor.name}
                                        />
                                    </div>

                                    {/* Latest rate */}
                                    <div className="text-sm">
                                        {vendor.latest_rate ? (
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold">
                                                    {formatRate(
                                                        vendor.latest_rate.rate,
                                                    )}
                                                    <span className="font-normal text-muted-foreground">
                                                        /kg
                                                    </span>
                                                </span>
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                        vendor.latest_rate
                                                            .date === today
                                                            ? 'bg-status-good/10 text-status-good-text'
                                                            : 'bg-muted text-muted-foreground',
                                                    )}
                                                >
                                                    {vendor.latest_rate
                                                        .source ===
                                                    'whatsapp' ? (
                                                        <MessageCircle className="size-3" />
                                                    ) : (
                                                        <PhoneCall className="size-3" />
                                                    )}
                                                    {vendor.latest_rate.date ===
                                                    today
                                                        ? 'Today'
                                                        : formatDayShort(
                                                              vendor.latest_rate
                                                                  .date,
                                                          )}
                                                </span>
                                            </div>
                                        ) : (
                                            <span className="text-muted-foreground">
                                                No rates yet
                                            </span>
                                        )}
                                    </div>

                                    {/* Actions */}
                                    <div className="flex gap-1.5 md:justify-end">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="rounded-lg"
                                            onClick={() => openEdit(vendor)}
                                        >
                                            <Pencil />
                                            Edit
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="rounded-lg text-muted-foreground hover:text-destructive"
                                            onClick={() => setDeleting(vendor)}
                                            aria-label={`Delete ${vendor.name}`}
                                        >
                                            <Trash2 />
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            </div>

            <VendorFormDialog
                vendor={editing}
                open={formOpen}
                onOpenChange={setFormOpen}
            />

            <ConfirmDeleteDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete ${deleting?.name ?? 'vendor'}?`}
                description={
                    deleting && deleting.rates_count > 0
                        ? `This also deletes their ${deleting.rates_count} saved rate${deleting.rates_count === 1 ? '' : 's'}. To keep the history, edit the vendor and untick "Active" instead.`
                        : 'This cannot be undone.'
                }
                action={
                    deleting ? VendorController.destroy.form(deleting.id) : null
                }
            />
        </>
    );
}

Vendors.layout = {
    breadcrumbs: [{ title: 'Vendors', href: vendorsIndex() }],
};
