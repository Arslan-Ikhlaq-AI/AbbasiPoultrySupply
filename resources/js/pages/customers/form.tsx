import { Form, Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    ArrowLeft,
    BadgePercent,
    Check,
    Info,
    NotebookPen,
    Route,
    Scale,
    Sparkles,
    Store,
    Wallet,
    X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import CustomerController from '@/actions/App/Http/Controllers/CustomerController';
import {
    Field,
    moneyInputClass,
    Page,
    RupeePrefix,
    Segmented,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { KgPerMaundInput } from '@/components/orders/kg-per-maund-input';
import { RoutePlacePicker } from '@/components/route/route-place-picker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { formatRate } from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    DELIVERY_KG_PER_MAUND,
    KG_PER_MAUND,
    POULTRY,
    POULTRY_TYPES,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import {
    create,
    edit,
    index as customersIndex,
    show,
} from '@/routes/customers';
import type {
    Customer,
    CustomerDiscount,
    DayRate,
    RouteStop,
} from '@/types/app';

type Rates = Record<PoultryType, DayRate>;

type Props = {
    /** null = a new customer */
    customer: Customer | null;
    /** Today's selling rates, to show what the customer pays. */
    sellingRates: Rates;
    /** Everyone on the delivery route, first stop first. */
    route: RouteStop[];
    /** Active drivers, to choose who normally delivers here. */
    drivers: { id: number; name: string }[];
};

type DiscountUnit = CustomerDiscount['unit'];

/** One discount box: what was typed and what it is per. */
type Discount = { amount: string; unit: DiscountUnit };

type Discounts = Record<PoultryType, Discount>;

/** Each type keeps its own colour, the same as on the order page. */
const ACCENT: Record<
    PoultryType,
    { band: string; border: string; icon: string }
> = {
    broiler: {
        band: 'from-brand-orange/[0.14] via-brand-orange/[0.05]',
        border: 'border-brand-orange/35',
        icon: 'bg-brand-orange text-white shadow-brand-orange/30',
    },
    breeder: {
        band: 'from-brand-blue/[0.14] via-brand-blue/[0.05]',
        border: 'border-brand-blue/35',
        icon: 'bg-brand-blue text-white shadow-brand-blue/30',
    },
    layer: {
        band: 'from-emerald-600/[0.14] via-emerald-600/[0.05]',
        border: 'border-emerald-600/35',
        icon: 'bg-emerald-600 text-white shadow-emerald-600/30',
    },
};

const PER: Record<DiscountUnit, string> = {
    kg: t('/kg'),
    maund: t('/maund'),
    piece: t('/pc'),
};

const UNIT_NAME: Record<DiscountUnit, string> = {
    kg: t('per kg'),
    maund: t('per maund'),
    piece: t('per piece'),
};

function startDiscounts(customer: Customer | null): Discounts {
    const start = (type: PoultryType): Discount => {
        const saved = customer?.discounts[type];

        return {
            amount: saved && saved.amount > 0 ? String(saved.amount) : '',
            unit: saved?.unit ?? POULTRY[type].tradeUnit,
        };
    };

    return {
        broiler: start('broiler'),
        breeder: start('breeder'),
        layer: start('layer'),
    };
}

/** Rs off per kg / piece: what an order stores. */
function perBase(discount: Discount): number {
    const amount = Number(discount.amount) || 0;

    return discount.unit === 'maund' ? amount / KG_PER_MAUND : amount;
}

/** A per kg rate shown in the unit the discount was typed in. */
function inUnit(baseRate: number, unit: DiscountUnit): number {
    return unit === 'maund' ? baseRate * KG_PER_MAUND : baseRate;
}

/** The page to add a customer, or change one. */
export default function CustomerForm({
    customer,
    sellingRates,
    route,
    drivers,
}: Props) {
    const [discounts, setDiscounts] = useState<Discounts>(() =>
        startDiscounts(customer),
    );
    const [kg, setKg] = useState(
        String(customer?.broiler_kg_per_maund ?? DELIVERY_KG_PER_MAUND),
    );
    const [active, setActive] = useState(customer?.is_active ?? true);
    const [random, setRandom] = useState(customer?.is_random ?? false);
    const [name, setName] = useState(customer?.name ?? '');

    const change = (type: PoultryType, patch: Partial<Discount>) =>
        setDiscounts((all) => ({
            ...all,
            [type]: { ...all[type], ...patch },
        }));

    const others = route.filter((stop) => stop.id !== customer?.id);
    // New customers start at the end of the route, ready to be moved up.
    const place =
        customer && !customer.needs_review
            ? customer.route_position
            : (customer?.route_position ?? others.length + 1);

    const back = customer ? show(customer.id) : customersIndex();

    return (
        <Page
            eyebrow={t('Customers')}
            title={
                customer
                    ? t('Edit :name', { name: customer.name })
                    : t('Add customer')
            }
            description={
                customer
                    ? t('Change the details or the usual discount, and save.')
                    : t(
                          'Their details, and any discount they always get. Orders sent on WhatsApp are matched by the phone number.',
                      )
            }
            actions={
                <Button
                    asChild
                    variant="outline"
                    className="h-10 rounded-xl px-4 font-semibold"
                >
                    <Link href={back}>
                        <ArrowLeft />
                        {customer ? t('Back') : t('All customers')}
                    </Link>
                </Button>
            }
        >
            {customer?.needs_review && (
                <div className="flex items-center gap-3 rounded-2xl border border-status-warning/40 bg-status-warning/10 px-4 py-3.5">
                    <AlertTriangle className="size-5 shrink-0 text-status-warning-text" />
                    <p className="text-sm">
                        <span className="font-bold">
                            {t('Needs checking')}.
                        </span>{' '}
                        {customer.source === 'website'
                            ? t(
                                  'This customer came from the website. Check the name and address, then press Save.',
                              )
                            : t(
                                  'This customer came from WhatsApp. Check the name and address, then press Save.',
                              )}
                    </p>
                </div>
            )}

            <Form
                {...(customer
                    ? CustomerController.update.form(customer.id)
                    : CustomerController.store.form())}
                options={{ preserveScroll: true }}
                onError={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]"
            >
                {({ processing, errors }) => (
                    <>
                        <div className="grid min-w-0 gap-6">
                            {/* 1. Who */}
                            <Step
                                number={1}
                                icon={Store}
                                title={t('Who are they?')}
                                description={t(
                                    'The shop name and the phone number they order from.',
                                )}
                            >
                                <div className="grid gap-5 md:grid-cols-2">
                                    <Field
                                        label={t('Customer or shop name')}
                                        htmlFor="customer-name"
                                        error={errors.name}
                                    >
                                        <Input
                                            id="customer-name"
                                            name="name"
                                            required
                                            autoFocus={!customer}
                                            value={name}
                                            onChange={(e) =>
                                                setName(e.target.value)
                                            }
                                            placeholder={t(
                                                'e.g. Al-Madina Chicken Shop',
                                            )}
                                            className="h-12"
                                        />
                                    </Field>
                                    <Field
                                        label={t('Phone / WhatsApp')}
                                        htmlFor="customer-phone"
                                        error={errors.phone}
                                    >
                                        <Input
                                            id="customer-phone"
                                            name="phone"
                                            type="tel"
                                            inputMode="tel"
                                            required
                                            defaultValue={
                                                customer?.phone_display
                                            }
                                            placeholder="0300 1234567"
                                            className="h-12"
                                        />
                                    </Field>
                                    <Field
                                        label={t('Person to talk to')}
                                        htmlFor="customer-contact"
                                        error={errors.contact_person}
                                        optional
                                    >
                                        <Input
                                            id="customer-contact"
                                            name="contact_person"
                                            defaultValue={
                                                customer?.contact_person ?? ''
                                            }
                                            className="h-12"
                                        />
                                    </Field>
                                    <Field
                                        label={t('Area')}
                                        htmlFor="customer-area"
                                        error={errors.area}
                                        optional
                                    >
                                        <Input
                                            id="customer-area"
                                            name="area"
                                            defaultValue={customer?.area ?? ''}
                                            placeholder={t('e.g. Saddar')}
                                            className="h-12"
                                        />
                                    </Field>
                                    <Field
                                        label={t('Address')}
                                        htmlFor="customer-address"
                                        error={errors.address}
                                        optional
                                        className="md:col-span-2"
                                    >
                                        <Input
                                            id="customer-address"
                                            name="address"
                                            defaultValue={
                                                customer?.address ?? ''
                                            }
                                            placeholder={t(
                                                'Shop number, street, market',
                                            )}
                                            className="h-12"
                                        />
                                    </Field>
                                </div>
                            </Step>

                            {/* 2. Where they come on the route */}
                            <Step
                                number={2}
                                icon={Route}
                                title={t('Place on the delivery route')}
                                description={t(
                                    'When does the driver reach them? Every new trip follows this order.',
                                )}
                            >
                                <RoutePlacePicker
                                    route={others}
                                    name={name}
                                    defaultPlace={place}
                                    error={errors.route_position}
                                />
                            </Step>

                            {/* 3. What a maund weighs for them */}
                            <Step
                                number={3}
                                icon={Scale}
                                title={t('Broiler: kg per maund')}
                                description={t(
                                    'We buy a maund as 40 kg. How many kg does this customer get for one maund? It is filled into every new order, and you can change it on the order.',
                                )}
                            >
                                <Field
                                    label={t('Kg per maund')}
                                    htmlFor="customer-kg"
                                    error={errors.broiler_kg_per_maund}
                                    hint={t(
                                        'Most customers get 38 kg. They still pay for the full maund.',
                                    )}
                                >
                                    <KgPerMaundInput
                                        id="customer-kg"
                                        name="broiler_kg_per_maund"
                                        value={kg}
                                        onChange={setKg}
                                    />
                                </Field>
                            </Step>

                            {/* 4. Usual discount */}
                            <Step
                                number={4}
                                icon={BadgePercent}
                                title={t('Usual discount')}
                                description={t(
                                    'Filled into every new order for this customer. You can still change or remove it on the order. Leave empty for no discount.',
                                )}
                            >
                                <div className="grid gap-4 lg:grid-cols-3">
                                    {POULTRY_TYPES.map((p) => (
                                        <DiscountCard
                                            key={p.value}
                                            type={p.value}
                                            discount={discounts[p.value]}
                                            error={
                                                errors[`${p.value}_discount`] ??
                                                errors[
                                                    `${p.value}_discount_unit`
                                                ]
                                            }
                                            onChange={(patch) =>
                                                change(p.value, patch)
                                            }
                                        />
                                    ))}
                                </div>
                            </Step>

                            {/* 5. Money */}
                            <Step number={5} icon={Wallet} title={t('Money')}>
                                <div className="grid gap-5 md:grid-cols-2">
                                    <Field
                                        label={t('Already receivable')}
                                        htmlFor="customer-opening"
                                        error={errors.opening_balance}
                                        hint={t(
                                            'Old money receivable from them before you started using this system.',
                                        )}
                                        optional
                                    >
                                        <div className="relative">
                                            <RupeePrefix />
                                            <Input
                                                id="customer-opening"
                                                name="opening_balance"
                                                type="number"
                                                inputMode="decimal"
                                                min="0"
                                                step="0.01"
                                                defaultValue={
                                                    customer?.opening_balance ||
                                                    ''
                                                }
                                                placeholder="0"
                                                className={moneyInputClass}
                                            />
                                        </div>
                                    </Field>
                                    <Field
                                        label={t('Credit limit')}
                                        htmlFor="customer-limit"
                                        error={errors.credit_limit}
                                        hint={t(
                                            'The highest receivable allowed. Leave empty for no limit.',
                                        )}
                                        optional
                                    >
                                        <div className="relative">
                                            <RupeePrefix />
                                            <Input
                                                id="customer-limit"
                                                name="credit_limit"
                                                type="number"
                                                inputMode="decimal"
                                                min="0"
                                                step="0.01"
                                                defaultValue={
                                                    customer?.credit_limit ?? ''
                                                }
                                                placeholder={t('No limit')}
                                                className={moneyInputClass}
                                            />
                                        </div>
                                    </Field>
                                </div>
                            </Step>

                            {/* 6. Notes */}
                            <Step
                                number={6}
                                icon={NotebookPen}
                                title={t('Notes')}
                            >
                                <Field
                                    label={t('Usual driver')}
                                    htmlFor="customer-driver"
                                    error={errors.usual_driver_id}
                                    hint={t(
                                        "New orders of this customer go on this driver's trip by themselves.",
                                    )}
                                    optional
                                >
                                    <select
                                        id="customer-driver"
                                        name="usual_driver_id"
                                        defaultValue={
                                            customer?.usual_driver_id ?? ''
                                        }
                                        className="h-12 w-full rounded-xl border bg-background px-3 text-base"
                                    >
                                        <option value="">
                                            {t('No usual driver')}
                                        </option>
                                        {drivers.map((driver) => (
                                            <option
                                                key={driver.id}
                                                value={driver.id}
                                            >
                                                {driver.name}
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                                <Field
                                    label={t('Notes')}
                                    htmlFor="customer-notes"
                                    error={errors.notes}
                                    optional
                                    className="[&>label]:sr-only"
                                >
                                    <Textarea
                                        id="customer-notes"
                                        name="notes"
                                        rows={2}
                                        defaultValue={customer?.notes ?? ''}
                                        placeholder={t(
                                            'e.g. Pays every Friday',
                                        )}
                                    />
                                </Field>

                                {/* The server treats a missing value as "active", so always send 1 or 0. */}
                                <input
                                    type="hidden"
                                    name="is_active"
                                    value={active ? '1' : '0'}
                                />
                                <div className="flex items-start gap-3 rounded-xl border bg-muted/40 p-3">
                                    <Checkbox
                                        id="customer-active"
                                        checked={active}
                                        onCheckedChange={(checked) =>
                                            setActive(checked === true)
                                        }
                                        className="mt-0.5 size-5"
                                    />
                                    <div className="grid gap-0.5">
                                        <Label
                                            htmlFor="customer-active"
                                            className="text-sm font-semibold"
                                        >
                                            {t('Active customer')}
                                        </Label>
                                        <p className="text-xs text-muted-foreground">
                                            {t(
                                                'Untick if you no longer sell to this customer. The history is kept.',
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <input
                                    type="hidden"
                                    name="is_random"
                                    value={random ? '1' : '0'}
                                />
                                <div className="flex items-start gap-3 rounded-xl border bg-muted/40 p-3">
                                    <Checkbox
                                        id="customer-random"
                                        checked={random}
                                        onCheckedChange={(checked) =>
                                            setRandom(checked === true)
                                        }
                                        className="mt-0.5 size-5"
                                    />
                                    <div className="grid gap-0.5">
                                        <Label
                                            htmlFor="customer-random"
                                            className="text-sm font-semibold"
                                        >
                                            {t('Random customer')}
                                        </Label>
                                        <p className="text-xs text-muted-foreground">
                                            {t(
                                                'Bought from a driver on the way. Untick to make them a regular customer. A random customer has no place on the delivery route.',
                                            )}
                                        </p>
                                    </div>
                                </div>
                            </Step>
                        </div>

                        {/* What they pay today, after the discount */}
                        <div className="grid gap-4 xl:sticky xl:top-20">
                            <PayPreview
                                name={name}
                                discounts={discounts}
                                rates={sellingRates}
                            />
                        </div>

                        {/* Floats at the bottom of the screen while the form is long. */}
                        <div className="sticky bottom-4 z-10 flex flex-col-reverse gap-2 rounded-2xl border bg-card/90 p-3 shadow-card-hover backdrop-blur sm:flex-row sm:items-center sm:justify-end xl:col-span-full">
                            <Button
                                asChild
                                variant="ghost"
                                className="h-11 rounded-xl px-5"
                            >
                                <Link href={back}>{t('Cancel')}</Link>
                            </Button>
                            <Button
                                type="submit"
                                disabled={processing}
                                className="h-11 rounded-xl px-6 font-semibold shadow-sm shadow-primary/25"
                            >
                                {processing ? <Spinner /> : <Check />}
                                {customer
                                    ? t('Save changes')
                                    : t('Add customer')}
                            </Button>
                        </div>
                    </>
                )}
            </Form>
        </Page>
    );
}

/** A numbered white card for one part of the form. */
function Step({
    number,
    icon: Icon,
    title,
    description,
    children,
}: {
    number: number;
    icon: LucideIcon;
    title: string;
    description?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Panel>
            <header className="flex items-center gap-3.5 border-b px-5 py-4 sm:px-6">
                <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                    <span className="absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-brand-orange text-[11px] font-bold text-white ring-2 ring-card">
                        {number}
                    </span>
                </span>
                <div className="min-w-0">
                    <h2 className="text-[15px] leading-tight font-bold">
                        {title}
                    </h2>
                    {description && (
                        <p className="mt-1 text-sm text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
            </header>
            <div className="grid gap-5 px-5 py-5 sm:px-6">{children}</div>
        </Panel>
    );
}

/** One type's usual discount: an amount, and per kg / maund / piece. */
function DiscountCard({
    type,
    discount,
    error,
    onChange,
}: {
    type: PoultryType;
    discount: Discount;
    error?: string;
    onChange: (patch: Partial<Discount>) => void;
}) {
    const info = POULTRY[type];
    const Icon = info.icon;
    const accent = ACCENT[type];
    const amount = Number(discount.amount) || 0;
    const id = `${type}-discount`;

    // "= Rs 1.25/kg" when typed per maund, "= Rs 50/maund" when per kg (breeder).
    const other =
        amount > 0 && type !== 'layer'
            ? discount.unit === 'maund'
                ? `= ${formatRate(Math.round((amount / KG_PER_MAUND) * 10000) / 10000)}${PER.kg}`
                : `= ${formatRate(amount * KG_PER_MAUND)}${PER.maund}`
            : null;

    return (
        <div
            className={cn(
                'overflow-hidden rounded-2xl border-2 bg-card transition-shadow',
                amount > 0 ? accent.border : 'border-border',
                amount > 0 && 'shadow-sm',
            )}
        >
            <input
                type="hidden"
                name={`${type}_discount_unit`}
                value={discount.unit}
                disabled={type === 'layer'}
            />

            <div
                className={cn(
                    'flex items-center gap-3 bg-gradient-to-r to-transparent px-4 py-3 rtl:bg-gradient-to-l',
                    accent.band,
                )}
            >
                <span
                    className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-xl shadow-md',
                        accent.icon,
                    )}
                >
                    <Icon className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="leading-tight font-bold">{info.label}</p>
                    <p className="text-xs text-muted-foreground">
                        {amount > 0
                            ? t(':amount off :unit', {
                                  amount: formatRate(amount),
                                  unit: UNIT_NAME[discount.unit],
                              })
                            : t('No discount')}
                    </p>
                </div>
                {amount > 0 && (
                    <button
                        type="button"
                        onClick={() => onChange({ amount: '' })}
                        className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-destructive"
                        aria-label={t('Remove the :label discount', {
                            label: info.label,
                        })}
                    >
                        <X className="size-4" />
                    </button>
                )}
            </div>

            <div className="grid gap-3 p-4">
                {type !== 'breeder' ? (
                    <p className="flex h-10 items-center rounded-xl bg-muted px-3 text-sm font-semibold text-muted-foreground">
                        {type === 'layer' ? t('Per piece') : t('Per maund')}
                    </p>
                ) : (
                    <Segmented
                        label={t(':label discount is per', {
                            label: info.label,
                        })}
                        value={discount.unit as 'kg' | 'maund'}
                        onChange={(unit) => onChange({ unit })}
                        options={[
                            { value: 'kg', label: t('Per kg') },
                            { value: 'maund', label: t('Per maund') },
                        ]}
                        className="[&>button]:flex-1"
                    />
                )}

                <div className="grid gap-1.5">
                    <Label htmlFor={id} className="sr-only">
                        {t(':label discount', { label: info.label })}
                    </Label>
                    <div className="relative">
                        <RupeePrefix />
                        <Input
                            id={id}
                            name={`${type}_discount`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            value={discount.amount}
                            onChange={(e) =>
                                onChange({ amount: e.target.value })
                            }
                            placeholder="0"
                            aria-invalid={error ? true : undefined}
                            className={cn(
                                moneyInputClass,
                                'pe-16',
                                amount > 0 &&
                                    'border-status-good/50 text-status-good-text',
                            )}
                        />
                        <span className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                            {PER[discount.unit]}
                        </span>
                    </div>
                    {error ? (
                        <p className="text-sm text-destructive">{error}</p>
                    ) : (
                        <p className="min-h-4 text-xs text-muted-foreground tabular-nums">
                            {other ?? (amount > 0 ? null : t('Optional'))}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}

/** The customer's prices today, in the brand colours. */
function PayPreview({
    name,
    discounts,
    rates,
}: {
    name: string;
    discounts: Discounts;
    rates: Rates;
}) {
    const any = POULTRY_TYPES.some((p) => perBase(discounts[p.value]) > 0);

    return (
        <Panel className="overflow-hidden">
            <div className="relative overflow-hidden bg-gradient-to-br from-brand-navy via-brand-blue to-brand-navy-deep px-5 py-5 text-white">
                <div
                    aria-hidden="true"
                    className="absolute -end-10 -top-12 size-40 rounded-full bg-brand-orange/25 blur-2xl"
                />
                <div
                    aria-hidden="true"
                    className="absolute -start-10 -bottom-16 size-40 rounded-full bg-brand-gold/15 blur-2xl"
                />
                <p className="relative flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-white/70 uppercase">
                    <Sparkles className="size-4" />
                    {t('What they pay today')}
                </p>
                <p className="relative mt-1 truncate text-2xl font-bold tracking-tight">
                    {name.trim() || t('New customer')}
                </p>
                <p className="relative mt-1 text-sm text-white/80">
                    {any
                        ? t("Today's rate less their usual discount")
                        : t("No discount: they pay the day's rate")}
                </p>
            </div>

            <ul className="divide-y">
                {POULTRY_TYPES.map((p) => {
                    const discount = discounts[p.value];
                    const off = perBase(discount);
                    const base = rates[p.value].rate;
                    // Show the price per maund when the discount is per maund.
                    const unit: DiscountUnit =
                        discount.unit === 'maund'
                            ? 'maund'
                            : p.value === 'layer'
                              ? 'piece'
                              : 'kg';

                    return (
                        <li
                            key={p.value}
                            className="flex items-center gap-3 px-5 py-3"
                        >
                            <span
                                className={cn(
                                    'size-2.5 shrink-0 rounded-full',
                                    p.dot,
                                )}
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold">
                                    {p.label}
                                </span>
                                <span className="block text-xs text-muted-foreground tabular-nums">
                                    {base === null
                                        ? t('No rate set yet')
                                        : off > 0
                                          ? t(':rate less :off', {
                                                rate: `${formatRate(inUnit(base, unit))}${PER[unit]}`,
                                                off: formatRate(
                                                    inUnit(off, unit),
                                                ),
                                            })
                                          : `${formatRate(inUnit(base, unit))}${PER[unit]}`}
                                </span>
                            </span>
                            {base !== null && (
                                <span
                                    className={cn(
                                        'text-sm font-bold tabular-nums',
                                        off > 0 && 'text-status-good-text',
                                    )}
                                >
                                    {formatRate(
                                        inUnit(Math.max(0, base - off), unit),
                                    )}
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        {PER[unit]}
                                    </span>
                                </span>
                            )}
                        </li>
                    );
                })}
            </ul>

            <p className="flex gap-2 border-t bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
                <Info className="mt-px size-4 shrink-0 text-primary" />
                {t(
                    'The discount is filled into each new order for this customer. On the order you can change it or remove it.',
                )}
            </p>
        </Panel>
    );
}

CustomerForm.layout = (props: Props) => ({
    breadcrumbs: [
        { title: t('Customers'), href: customersIndex() },
        ...(props.customer
            ? [
                  {
                      title: props.customer.name,
                      href: show(props.customer.id),
                  },
                  { title: t('Edit'), href: edit(props.customer.id) },
              ]
            : [{ title: t('Add customer'), href: create() }]),
    ],
});
