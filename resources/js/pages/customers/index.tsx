import { Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    BadgePercent,
    Ban,
    CheckCircle2,
    MoreVertical,
    Pencil,
    Plus,
    Search,
    ShoppingBasket,
    Trash2,
    Users,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import CustomerController from '@/actions/App/Http/Controllers/CustomerController';
import {
    EmptyState,
    FormDialog,
    Page,
    Pill,
    Segmented,
} from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { customerFormMessage, FormLinkMenuItems } from '@/components/form-link';
import {
    BalanceLabel,
    SourceMark,
} from '@/components/customers/customer-marks';
import {
    DiscountChips,
    discountedTypes,
} from '@/components/customers/discount-chips';
import { Panel } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { DELIVERY_KG_PER_MAUND } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { create as orderCreate } from '@/routes/orders';
import {
    create,
    edit,
    formLink,
    index as customersIndex,
    show,
} from '@/routes/customers';
import type { Customer } from '@/types/app';

type Props = {
    customers: Customer[];
    totalOutstanding: number;
};

/** Regular customers, or those who bought from a driver on the way. */
type Tab = 'regular' | 'random';

type Filter = 'all' | 'owes' | 'discount' | 'check' | 'inactive';

/** Customer, area, usual discount, orders, balance, actions: the same on every row. */
const COLUMNS =
    'lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_5rem_9rem_7.5rem] lg:items-center lg:gap-x-5';

export default function Customers({ customers, totalOutstanding }: Props) {
    const { can } = usePage().props.auth;
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');
    const [tab, setTab] = useState<Tab>('regular');
    const [deleting, setDeleting] = useState<Customer | null>(null);

    const owing = customers.filter((c) => c.balance > 0).length;
    const toCheck = customers.filter((c) => c.needs_review).length;
    const inactive = customers.filter((c) => !c.is_active).length;
    const withDiscount = customers.filter(
        (c) => discountedTypes(c.discounts).length > 0,
    ).length;

    const random = customers.filter((c) => c.is_random);
    const inTab =
        tab === 'random' ? random : customers.filter((c) => !c.is_random);
    const tabCount = (match: (c: Customer) => boolean) =>
        inTab.filter(match).length;
    const tabDiscount = tabCount(
        (c) => discountedTypes(c.discounts).length > 0,
    );
    const tabCheck = tabCount((c) => c.needs_review);
    const tabInactive = tabCount((c) => !c.is_active);

    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');

    const visible = inTab.filter((c) => {
        if (filter === 'owes' && c.balance <= 0) {
            return false;
        }

        if (
            filter === 'discount' &&
            discountedTypes(c.discounts).length === 0
        ) {
            return false;
        }

        if (filter === 'check' && !c.needs_review) {
            return false;
        }

        if (filter === 'inactive' && c.is_active) {
            return false;
        }

        if (q === '') {
            return true;
        }

        return (
            c.name.toLowerCase().includes(q) ||
            (c.area ?? '').toLowerCase().includes(q) ||
            (c.address ?? '').toLowerCase().includes(q) ||
            (c.contact_person ?? '').toLowerCase().includes(q) ||
            (digits.length >= 3 &&
                (c.phone.includes(digits) ||
                    c.phone.includes(digits.replace(/^0/, ''))))
        );
    });

    const filters: { value: Filter; label: string; count: number }[] = [
        { value: 'all', label: t('All'), count: inTab.length },
        {
            value: 'owes',
            label: t('Receivable'),
            count: tabCount((c) => c.balance > 0),
        },
        ...(tabDiscount > 0
            ? [
                  {
                      value: 'discount' as const,
                      label: t('With discount'),
                      count: tabDiscount,
                  },
              ]
            : []),
        ...(tabCheck > 0
            ? [
                  {
                      value: 'check' as const,
                      label: t('Needs checking'),
                      count: tabCheck,
                  },
              ]
            : []),
        ...(tabInactive > 0
            ? [
                  {
                      value: 'inactive' as const,
                      label: t('Inactive'),
                      count: tabInactive,
                  },
              ]
            : []),
    ];

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Customers')}
            description={t(
                'The shops and people you sell to, their usual discount, and how much is receivable from each one.',
            )}
            actions={
                can.operations && (
                    <Button
                        asChild
                        className="h-11 rounded-xl px-5 font-bold shadow-md shadow-primary/20"
                    >
                        <Link href={create()}>
                            <Plus />
                            {t('Add customer')}
                        </Link>
                    </Button>
                )
            }
        >
            {/* The customer book in four numbers */}
            <Panel className="overflow-hidden">
                <dl className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
                    <Stat
                        icon={Users}
                        label={t('Customers')}
                        value={String(customers.length)}
                        note={
                            inactive > 0
                                ? t(':count active · :inactive inactive', {
                                      count: customers.length - inactive,
                                      inactive,
                                  })
                                : t('All active')
                        }
                    />
                    <Stat
                        icon={Wallet}
                        label={t('Receivable')}
                        value={formatRupees(totalOutstanding)}
                        note={
                            owing > 0
                                ? owing === 1
                                    ? t('From :owing customer', {
                                          owing,
                                      })
                                    : t('From :owing customers', {
                                          owing,
                                      })
                                : t('Nothing receivable')
                        }
                        tone={totalOutstanding > 0 ? 'critical' : undefined}
                    />
                    <Stat
                        icon={BadgePercent}
                        label={t('With a discount')}
                        value={String(withDiscount)}
                        note={t('Filled into their new orders')}
                    />
                    <Stat
                        icon={AlertTriangle}
                        label={t('Need checking')}
                        value={String(toCheck)}
                        note={
                            toCheck > 0
                                ? t('New from WhatsApp')
                                : t('All checked')
                        }
                        tone={toCheck > 0 ? 'warning' : undefined}
                    />
                </dl>
            </Panel>

            <Segmented
                label={t('Customers')}
                value={tab}
                onChange={(next) => {
                    setTab(next);
                    setFilter('all');
                }}
                options={[
                    {
                        value: 'regular',
                        label: t('Regular customers'),
                        count: customers.length - random.length,
                    },
                    {
                        value: 'random',
                        label: t('Random customers'),
                        count: random.length,
                    },
                ]}
                className="h-12 w-full sm:w-max [&>button]:flex-1 [&>button]:justify-center [&>button]:px-5"
            />
            {tab === 'random' && (
                <p className="-mt-2 text-sm text-muted-foreground">
                    {t(
                        'They bought from a driver on the way. To make one a regular customer, edit it and untick “Random customer”.',
                    )}
                </p>
            )}

            <Panel className="overflow-hidden">
                {/* Filters and search */}
                <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-5">
                    <div className="-mx-1 max-w-full overflow-x-auto px-1">
                        <Segmented
                            label={t('Show')}
                            value={filter}
                            onChange={setFilter}
                            options={filters.map((f) => ({
                                ...f,
                                dot:
                                    f.value === 'check'
                                        ? 'bg-status-warning'
                                        : f.value === 'owes'
                                          ? 'bg-status-critical'
                                          : f.value === 'discount'
                                            ? 'bg-status-good'
                                            : undefined,
                            }))}
                            className="w-max"
                        />
                    </div>
                    <div className="relative ms-auto w-full sm:w-72">
                        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t('Search name, phone or area')}
                            aria-label={t('Search customers')}
                            className="h-10 rounded-xl ps-9"
                        />
                    </div>
                </div>

                {tab === 'random' && random.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title={t('No random customers yet')}
                        description={t(
                            'When a driver sells to somebody new on the way, the customer shows here.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : customers.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title={t('No customers yet')}
                        description={
                            can.operations
                                ? t(
                                      'Add the shops you sell to. Customers who order on WhatsApp are added here automatically.',
                                  )
                                : t(
                                      'Customers will show here once the office adds them.',
                                  )
                        }
                        action={
                            can.operations && (
                                <Button
                                    asChild
                                    className="h-11 rounded-xl font-semibold"
                                >
                                    <Link href={create()}>
                                        <Plus />
                                        {t('Add your first customer')}
                                    </Link>
                                </Button>
                            )
                        }
                        className="m-4 sm:m-6"
                    />
                ) : visible.length === 0 ? (
                    <EmptyState
                        icon={Search}
                        title={t('No customer found')}
                        description={t(
                            'Try another name or phone number, or press All.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <>
                        {/* Column names (wide screens) */}
                        <div
                            className={cn(
                                'hidden border-b bg-muted/40 px-5 py-2.5 text-xs font-semibold text-muted-foreground',
                                COLUMNS,
                            )}
                        >
                            <span>{t('Customer')}</span>
                            <span>{t('Area')}</span>
                            <span>{t('Usual discount')}</span>
                            <span className="text-end">{t('Orders')}</span>
                            <span className="text-end">{t('Balance')}</span>
                            <span className="sr-only">{t('Actions')}</span>
                        </div>
                        <ul className="divide-y">
                            {visible.map((customer) => (
                                <CustomerRow
                                    key={customer.id}
                                    customer={customer}
                                    canEdit={can.operations}
                                    onDelete={() => setDeleting(customer)}
                                />
                            ))}
                        </ul>
                    </>
                )}
            </Panel>

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Delete :name?', {
                    name: deleting?.name ?? t('customer'),
                })}
                description={t(
                    'A customer with orders or payments cannot be deleted. Edit it and untick “Active customer” instead.',
                )}
                action={
                    deleting
                        ? CustomerController.destroy.form(deleting.id)
                        : null
                }
                submitLabel={t('Delete customer')}
                destructive
                formKey={deleting?.id}
            />
        </Page>
    );
}

function Stat({
    icon: Icon,
    label,
    value,
    note,
    tone,
}: {
    icon: LucideIcon;
    label: string;
    value: string;
    note: string;
    tone?: 'critical' | 'warning';
}) {
    return (
        <div className="min-w-0 bg-card px-4 py-4 sm:px-5">
            <dt className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
                {label}
            </dt>
            <dd
                className={cn(
                    'mt-1 truncate text-2xl leading-tight font-bold tabular-nums',
                    tone === 'critical' && 'text-status-critical-text',
                    tone === 'warning' && 'text-status-warning-text',
                )}
            >
                {value}
            </dd>
            <dd className="mt-0.5 truncate text-xs text-muted-foreground">
                {note}
            </dd>
        </div>
    );
}

function CustomerRow({
    customer,
    canEdit,
    onDelete,
}: {
    customer: Customer;
    canEdit: boolean;
    onDelete: () => void;
}) {
    const orders = customer.orders_count ?? 0;

    return (
        <li
            className={cn(
                'relative grid gap-3 px-4 py-3.5 transition-colors hover:bg-muted/30 sm:px-5',
                COLUMNS,
                customer.needs_review &&
                    'bg-status-warning/[0.06] before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-status-warning',
                !customer.is_active && 'text-muted-foreground',
            )}
        >
            {/* Who */}
            <div className="min-w-0">
                <Link
                    href={show(customer.id)}
                    className="flex min-w-0 items-center gap-2 rounded font-bold hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                    <span className="truncate">{customer.name}</span>
                    <SourceMark source={customer.source} />
                </Link>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    <bdi dir="ltr">{customer.phone_display}</bdi>
                    {customer.contact_person && ` · ${customer.contact_person}`}
                    <span className="lg:hidden">
                        {customer.area && ` · ${customer.area}`}
                    </span>
                </p>
                {(customer.needs_review ||
                    !customer.is_active ||
                    customer.over_limit) && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {customer.needs_review && (
                            <Pill tone="warning" icon={AlertTriangle}>
                                {t('Needs checking')}
                            </Pill>
                        )}
                        {!customer.is_active && (
                            <Pill tone="muted" icon={Ban}>
                                {t('Inactive')}
                            </Pill>
                        )}
                        {customer.over_limit && (
                            <Pill tone="critical" icon={AlertTriangle}>
                                {t('Over limit')}
                            </Pill>
                        )}
                    </div>
                )}
            </div>

            {/* Where (wide screens) */}
            <div className="hidden min-w-0 text-sm lg:block">
                <p className="truncate">
                    {customer.area ?? (
                        <span className="text-muted-foreground">—</span>
                    )}
                </p>
                {customer.route_position !== null && (
                    <p className="truncate text-xs text-muted-foreground">
                        {t('Stop :number on the route', {
                            number: customer.route_position,
                        })}
                    </p>
                )}
            </div>

            {/* Usual discount */}
            <div className="min-w-0">
                <DiscountChips
                    discounts={customer.discounts}
                    empty={t('No discount')}
                />
                {/* Only when it is not the usual 38 kg */}
                {customer.broiler_kg_per_maund !== DELIVERY_KG_PER_MAUND && (
                    <p className="mt-1 text-xs font-semibold text-brand-orange tabular-nums">
                        {t(':kg kg per maund', {
                            kg: customer.broiler_kg_per_maund,
                        })}
                    </p>
                )}
            </div>

            {/* Orders and balance: side by side on phones */}
            <div className="flex items-center justify-between gap-3 lg:contents">
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums lg:justify-end">
                    <ShoppingBasket
                        className="size-4 lg:hidden"
                        aria-hidden="true"
                    />
                    <span
                        className={cn(
                            'font-semibold',
                            orders > 0 && 'text-foreground',
                        )}
                    >
                        {orders}
                    </span>
                    <span className="lg:hidden">
                        {orders === 1 ? t('order') : t('orders')}
                    </span>
                </p>
                <div className="text-end">
                    <BalanceLabel balance={customer.balance} />
                </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-1.5">
                {customer.needs_review && canEdit ? (
                    <Button
                        asChild
                        size="sm"
                        className="h-9 rounded-lg font-semibold"
                    >
                        <Link href={edit(customer.id)}>
                            <CheckCircle2 />
                            {t('Check')}
                        </Link>
                    </Button>
                ) : (
                    <ContactLinks
                        phone={customer.phone}
                        name={customer.name}
                        className="gap-1.5 [&_a]:size-9 [&_a]:rounded-lg"
                    />
                )}
                {canEdit && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="size-9 rounded-lg"
                                aria-label={t('More actions for :name', {
                                    name: customer.name,
                                })}
                            >
                                <MoreVertical />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-48">
                            <DropdownMenuItem asChild>
                                <Link href={edit(customer.id)}>
                                    <Pencil />
                                    {t('Edit customer')}
                                </Link>
                            </DropdownMenuItem>
                            {customer.is_active && (
                                <DropdownMenuItem asChild>
                                    <Link
                                        href={orderCreate({
                                            query: { customer: customer.id },
                                        })}
                                    >
                                        <Plus />
                                        {t('New order')}
                                    </Link>
                                </DropdownMenuItem>
                            )}
                            {customer.form_url && customer.is_active && (
                                <>
                                    <DropdownMenuSeparator />
                                    <FormLinkMenuItems
                                        url={customer.form_url}
                                        phone={customer.phone}
                                        message={customerFormMessage(
                                            customer.form_url,
                                        )}
                                        resetUrl={formLink.url(customer.id)}
                                        sendLabel={t(
                                            'Send order link on WhatsApp',
                                        )}
                                    />
                                </>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                onSelect={onDelete}
                                className="text-destructive focus:text-destructive"
                            >
                                <Trash2 />
                                {t('Delete customer')}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </li>
    );
}

Customers.layout = {
    breadcrumbs: [{ title: t('Customers'), href: customersIndex() }],
};
