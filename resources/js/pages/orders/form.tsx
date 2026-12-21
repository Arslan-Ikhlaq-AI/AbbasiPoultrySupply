import { Form, Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    ArrowLeft,
    BadgePercent,
    CalendarDays,
    Check,
    CheckCircle2,
    Plus,
    ReceiptText,
    Scale,
    ShoppingBasket,
    UserRound,
    X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import {
    Field,
    moneyInputClass,
    Page,
    QuantityInput,
    RupeePrefix,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { discountText } from '@/components/customers/discount-chips';
import { CustomerPicker } from '@/components/orders/customer-picker';
import {
    kgPerMaund,
    KgPerMaundInput,
} from '@/components/orders/kg-per-maund-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import {
    formatDayMedium,
    formatDayShort,
    formatRate,
    formatRupees,
} from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    DELIVERY_KG_PER_MAUND,
    formatDeliveryQty,
    POULTRY,
    POULTRY_TYPES,
    rateSuffix,
    rateText,
    toBaseRate,
    toTradeRate,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { create as customerCreate } from '@/routes/customers';
import { create, edit, index as ordersIndex } from '@/routes/orders';
import type {
    CustomerDiscount,
    CustomerDiscounts,
    CustomerOption,
    DayRate,
    Order,
} from '@/types/app';

type Rates = Record<PoultryType, DayRate>;

type Props = {
    /** null = a new order */
    order: Order | null;
    /** The day the rates below are for. */
    date: string;
    today: string;
    customers: CustomerOption[];
    customerId: number | null;
    /** Editing: the customer's usual discount (a new order reads it from `customers`). */
    usualDiscounts: CustomerDiscounts | null;
    /** Editing: the kg of broiler the customer usually gets for a maund. */
    usualKgPerMaund: number | null;
    sellingRates: Rates;
};

/** One type on the order. */
type Line = {
    /** kg / pieces */
    quantity: number | null;
    /** As typed: Rs per maund (broiler), kg or piece. */
    rate: string;
    /** Typed by hand: stays put when the day (and so the standard rate) changes. */
    rateTouched: boolean;
    /** Rs off, per the same unit as the rate. */
    discount: string;
    /** Typed by hand: stays put when another customer is picked. */
    discountTouched: boolean;
    /** Broiler: the kg the customer gets for a maund, as typed. */
    kg: string;
    /** Typed by hand: stays put when another customer is picked. */
    kgTouched: boolean;
};

type Lines = Record<PoultryType, Line | null>;

/** Each type keeps its own colour all the way through the form. */
const ACCENT: Record<
    PoultryType,
    { band: string; border: string; icon: string; add: string }
> = {
    broiler: {
        band: 'from-brand-orange/[0.14] via-brand-orange/[0.05]',
        border: 'border-brand-orange/40',
        icon: 'bg-brand-orange text-white shadow-brand-orange/30',
        add: 'hover:border-brand-orange/60 hover:bg-brand-orange/[0.05] [&_.add-icon]:text-brand-orange',
    },
    breeder: {
        band: 'from-brand-blue/[0.14] via-brand-blue/[0.05]',
        border: 'border-brand-blue/40',
        icon: 'bg-brand-blue text-white shadow-brand-blue/30',
        add: 'hover:border-brand-blue/60 hover:bg-brand-blue/[0.05] [&_.add-icon]:text-brand-blue dark:[&_.add-icon]:text-blue-300',
    },
    layer: {
        band: 'from-emerald-600/[0.14] via-emerald-600/[0.05]',
        border: 'border-emerald-600/40',
        icon: 'bg-emerald-600 text-white shadow-emerald-600/30',
        add: 'hover:border-emerald-600/60 hover:bg-emerald-600/[0.05] [&_.add-icon]:text-emerald-600',
    },
};

/** A stored rate or discount as it goes in the box: broiler per maund ("" = none). */
const boxText = (type: PoultryType, rate: number | null) =>
    rate === null ? '' : String(toTradeRate(type, rate));

/** The customer's usual discount for a type, as it goes in the box ("" = none). */
function usualText(usual: CustomerDiscounts | null, type: PoultryType): string {
    const perBase = usual?.[type].per_base ?? 0;

    return perBase > 0 ? boxText(type, perBase) : '';
}

function newLine(
    type: PoultryType,
    rates: Rates,
    usual: CustomerDiscounts | null,
    usualKg: number,
): Line {
    return {
        quantity: null,
        rate: boxText(type, rates[type].rate),
        rateTouched: false,
        discount: usualText(usual, type),
        discountTouched: false,
        kg: String(usualKg),
        kgTouched: false,
    };
}

function startLines(
    order: Order | null,
    rates: Rates,
    usual: CustomerDiscounts | null,
    usualKg: number,
): Lines {
    const lines: Lines = { broiler: null, breeder: null, layer: null };

    if (!order) {
        lines.broiler = newLine('broiler', rates, usual, usualKg);

        return lines;
    }

    for (const item of order.items) {
        lines[item.poultry_type] = {
            quantity: item.quantity,
            rate: boxText(item.poultry_type, item.rate),
            rateTouched:
                item.rate !== null &&
                item.rate !== rates[item.poultry_type].rate,
            discount:
                item.discount > 0
                    ? boxText(item.poultry_type, item.discount)
                    : '',
            discountTouched: true,
            kg: String(item.kg_per_maund),
            kgTouched: true,
        };
    }

    return lines;
}

/**
 * What one line comes to. The quantity is in kg / pieces, so the rates are
 * worked out per kg / piece too. The discount never takes the rate
 * below zero.
 */
function work(type: PoultryType, line: Line) {
    const quantity = line.quantity ?? 0;
    const rate = toBaseRate(type, Number(line.rate) || 0);
    const discount = Math.min(
        toBaseRate(type, Number(line.discount) || 0),
        rate,
    );

    return {
        rate,
        discount,
        net: rate - discount,
        gross: quantity * rate,
        saved: quantity * discount,
        total: quantity * (rate - discount),
    };
}

/** "5 maund (187.5 kg)": the line as the customer gets it. */
function lineQty(
    type: PoultryType,
    line: Line,
    usualKg: number = DELIVERY_KG_PER_MAUND,
): string {
    return formatDeliveryQty(
        type,
        line.quantity,
        kgPerMaund(line.kg) ?? usualKg,
    );
}

/** "items.0.quantity" -> "items[0][quantity]", to find the field with an error. */
function fieldName(key: string): string {
    const [first, ...rest] = key.split('.');

    return first + rest.map((part) => `[${part}]`).join('');
}

/** One page to take a new order, or change one that has not gone out yet. */
export default function OrderForm({
    order,
    date,
    today,
    customers,
    customerId,
    usualDiscounts,
    usualKgPerMaund,
    sellingRates,
}: Props) {
    // The chosen customer's usual discount, filled into each line.
    const [usual, setUsual] = useState<CustomerDiscounts | null>(
        () =>
            usualDiscounts ??
            customers.find((c) => c.id === customerId)?.discounts ??
            null,
    );
    // The kg of broiler they usually get for a maund.
    const [usualKg, setUsualKg] = useState<number>(
        () =>
            usualKgPerMaund ??
            customers.find((c) => c.id === customerId)?.kg_per_maund ??
            DELIVERY_KG_PER_MAUND,
    );
    const [lines, setLines] = useState<Lines>(() =>
        startLines(order, sellingRates, usual, usualKg),
    );
    const [deliveryDate, setDeliveryDate] = useState(
        order?.delivery_date ?? date,
    );
    const [customer, setCustomer] = useState<{
        name: string;
        detail: string;
    } | null>(() => {
        if (order?.customer) {
            return {
                name: order.customer.name,
                detail: order.customer.phone_display,
            };
        }

        const chosen = customers.find((c) => c.id === customerId);

        return chosen
            ? { name: chosen.name, detail: chosen.phone_display }
            : null;
    });

    const patch = (type: PoultryType, change: Partial<Line>) =>
        setLines((all) => ({
            ...all,
            [type]: all[type] ? { ...all[type], ...change } : all[type],
        }));

    const active = POULTRY_TYPES.filter((p) => lines[p.value] !== null).map(
        (p) => ({ type: p.value, line: lines[p.value] as Line }),
    );
    const totals = active.reduce(
        (sum, { type, line }) => {
            const w = work(type, line);

            return {
                gross: sum.gross + w.gross,
                saved: sum.saved + w.saved,
                total: sum.total + w.total,
            };
        },
        { gross: 0, saved: 0, total: 0 },
    );

    // Types on the order whose rate for the delivery day is not set yet.
    const waiting = active.filter(({ type }) => !sellingRates[type].is_set);
    const badDiscount = active.some(
        ({ line }) =>
            line.rate !== '' &&
            (Number(line.discount) || 0) > Number(line.rate),
    );

    /** A new day can mean a new standard rate: lines not typed by hand follow it. */
    const changeDay = (value: string) => {
        setDeliveryDate(value);

        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return;
        }

        router.get(
            order ? edit.url(order.id) : create.url(),
            { date: value },
            {
                only: ['sellingRates', 'date'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onSuccess: (page) => {
                    const rates = page.props.sellingRates as Rates;

                    setLines((all) => {
                        const next = { ...all };

                        for (const p of POULTRY_TYPES) {
                            const line = next[p.value];

                            if (line && !line.rateTouched) {
                                next[p.value] = {
                                    ...line,
                                    rate: boxText(p.value, rates[p.value].rate),
                                };
                            }
                        }

                        return next;
                    });
                },
            },
        );
    };

    /** A new customer brings their usual discount and kg per maund to every line not typed by hand. */
    const pickCustomer = (c: CustomerOption | null) => {
        const next = c?.discounts ?? null;

        setCustomer(c ? { name: c.name, detail: c.phone_display } : null);
        const nextKg = c?.kg_per_maund ?? DELIVERY_KG_PER_MAUND;
        setUsual(next);
        setUsualKg(nextKg);
        setLines((all) => {
            const changed = { ...all };

            for (const p of POULTRY_TYPES) {
                const line = changed[p.value];

                if (line) {
                    changed[p.value] = {
                        ...line,
                        discount: line.discountTouched
                            ? line.discount
                            : usualText(next, p.value),
                        kg: line.kgTouched ? line.kg : String(nextKg),
                    };
                }
            }

            return changed;
        });
    };

    const focusFirstError = (errors: Record<string, string>) => {
        const key = Object.keys(errors)[0];
        const input = key
            ? document.querySelector<HTMLElement>(
                  `[name="${fieldName(key)}"]:not([type="hidden"]), [data-field="${key}"]`,
              )
            : null;

        if (input) {
            input.scrollIntoView({ block: 'center', behavior: 'smooth' });
            input.focus({ preventScroll: true });
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    return (
        <Page
            eyebrow={t('Orders')}
            title={
                order
                    ? t('Edit order :number', { number: order.number })
                    : t('New order')
            }
            description={
                order
                    ? t('Change what they need and save.')
                    : t(
                          'Pick the customer, tap what they need, and save. The day’s selling rate is filled in for you.',
                      )
            }
            actions={
                <Button
                    asChild
                    variant="outline"
                    className="h-10 rounded-xl px-4 font-semibold"
                >
                    <Link href={ordersIndex({ query: { date: deliveryDate } })}>
                        <ArrowLeft />
                        {t('All orders')}
                    </Link>
                </Button>
            }
        >
            <Form
                {...(order
                    ? OrderController.update.form(order.id)
                    : OrderController.store.form())}
                options={{ preserveScroll: true }}
                onError={focusFirstError}
                className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]"
            >
                {({ processing, errors }) => (
                    <>
                        <div className="grid min-w-0 gap-6">
                            {/* 1. Who */}
                            <Step
                                number={1}
                                icon={UserRound}
                                title={t('Customer')}
                                description={
                                    order ? (
                                        t(
                                            'The customer of an order cannot change.',
                                        )
                                    ) : (
                                        <>
                                            {t(
                                                'Search by name, area or phone.',
                                            )}{' '}
                                            <Link
                                                href={customerCreate()}
                                                className="font-semibold text-primary hover:underline"
                                            >
                                                {t('New customer?')}
                                            </Link>
                                        </>
                                    )
                                }
                            >
                                {order?.customer ? (
                                    <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                            <UserRound className="size-5" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="truncate font-bold">
                                                {order.customer.name}
                                            </p>
                                            <p className="truncate text-xs text-muted-foreground">
                                                <bdi dir="ltr">
                                                    {
                                                        order.customer
                                                            .phone_display
                                                    }
                                                </bdi>
                                                {order.customer.area &&
                                                    ` · ${order.customer.area}`}
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <Field
                                        label={t('Customer')}
                                        error={errors.customer_id}
                                        className="[&>label]:sr-only"
                                    >
                                        <CustomerPicker
                                            customers={customers}
                                            defaultId={customerId ?? undefined}
                                            onChange={pickCustomer}
                                            emptyText={t(
                                                'No customer found. Customers who already have an order made today are not listed.',
                                            )}
                                        />
                                    </Field>
                                )}
                            </Step>

                            {/* 2. What */}
                            <Step
                                number={2}
                                icon={ShoppingBasket}
                                title={t('What do they need?')}
                                description={t(
                                    'Tap a type to add it. A discount is taken off every maund, kg or piece.',
                                )}
                            >
                                <div className="grid gap-4">
                                    {POULTRY_TYPES.map((p) => {
                                        const line = lines[p.value];
                                        const index = active.findIndex(
                                            (a) => a.type === p.value,
                                        );

                                        return line ? (
                                            <TypeLine
                                                key={p.value}
                                                type={p.value}
                                                index={index}
                                                line={line}
                                                usual={usual?.[p.value] ?? null}
                                                usualKg={usualKg}
                                                dayRate={sellingRates[p.value]}
                                                errors={errors}
                                                onChange={(change) =>
                                                    patch(p.value, change)
                                                }
                                                onRemove={() =>
                                                    setLines((all) => ({
                                                        ...all,
                                                        [p.value]: null,
                                                    }))
                                                }
                                            />
                                        ) : (
                                            <AddType
                                                key={p.value}
                                                type={p.value}
                                                dayRate={sellingRates[p.value]}
                                                onAdd={() =>
                                                    setLines((all) => ({
                                                        ...all,
                                                        [p.value]: newLine(
                                                            p.value,
                                                            sellingRates,
                                                            usual,
                                                            usualKg,
                                                        ),
                                                    }))
                                                }
                                            />
                                        );
                                    })}
                                    {(errors.items || active.length === 0) && (
                                        <p className="text-sm font-medium text-destructive">
                                            {errors.items ??
                                                t(
                                                    'Add at least one item to the order.',
                                                )}
                                        </p>
                                    )}
                                </div>
                            </Step>

                            {/* 3. When */}
                            <Step
                                number={3}
                                icon={CalendarDays}
                                title={t('Delivery')}
                            >
                                <div className="grid gap-5 md:grid-cols-2">
                                    <Field
                                        label={t('Delivery day')}
                                        htmlFor="order-date"
                                        error={errors.delivery_date}
                                        hint={
                                            deliveryDate === today
                                                ? t('Today')
                                                : deliveryDate
                                                  ? formatDayMedium(
                                                        deliveryDate,
                                                    )
                                                  : undefined
                                        }
                                    >
                                        <Input
                                            id="order-date"
                                            name="delivery_date"
                                            type="date"
                                            required
                                            value={deliveryDate}
                                            onChange={(e) =>
                                                changeDay(e.target.value)
                                            }
                                            className="h-12"
                                        />
                                    </Field>
                                    <Field
                                        label={t('Note')}
                                        htmlFor="order-note"
                                        optional
                                        error={errors.note}
                                    >
                                        <Input
                                            id="order-note"
                                            name="note"
                                            maxLength={500}
                                            defaultValue={order?.note ?? ''}
                                            placeholder={t(
                                                'e.g. deliver before 9am',
                                            )}
                                            className="h-12"
                                        />
                                    </Field>
                                </div>
                            </Step>
                        </div>

                        {/* The bill as it builds up */}
                        <div className="grid gap-4 xl:sticky xl:top-20">
                            <Summary
                                customer={customer}
                                active={active}
                                totals={totals}
                                deliveryDate={deliveryDate}
                                today={today}
                            />
                            {waiting.length > 0 && (
                                <RateWarning
                                    waiting={waiting.map((w) => w.type)}
                                    rates={sellingRates}
                                />
                            )}
                        </div>

                        {/* Floats at the bottom of the screen while the form is long. */}
                        <div className="sticky bottom-4 z-10 flex flex-col-reverse gap-2 rounded-2xl border bg-card/90 p-3 shadow-card-hover backdrop-blur sm:flex-row sm:items-center sm:justify-end xl:col-span-full">
                            <p className="me-auto hidden text-sm text-muted-foreground sm:block">
                                {active.length > 0 && (
                                    <>
                                        {t('Order total')}{' '}
                                        <span className="font-bold text-foreground tabular-nums">
                                            {formatRupees(
                                                Math.round(totals.total),
                                            )}
                                        </span>
                                    </>
                                )}
                            </p>
                            <Button
                                asChild
                                variant="ghost"
                                className="h-11 rounded-xl px-5"
                            >
                                <Link
                                    href={ordersIndex({
                                        query: { date: deliveryDate },
                                    })}
                                >
                                    {t('Cancel')}
                                </Link>
                            </Button>
                            <Button
                                type="submit"
                                disabled={
                                    processing ||
                                    active.length === 0 ||
                                    badDiscount
                                }
                                className="h-11 rounded-xl px-6 font-semibold shadow-sm shadow-primary/25"
                            >
                                {processing ? <Spinner /> : <Check />}
                                {order ? t('Save changes') : t('Save order')}
                            </Button>
                        </div>
                    </>
                )}
            </Form>
        </Page>
    );
}

/** A numbered white card for one step of the form. */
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

/** A type not on the order yet: one tap adds it. */
function AddType({
    type,
    dayRate,
    onAdd,
}: {
    type: PoultryType;
    dayRate: DayRate;
    onAdd: () => void;
}) {
    const info = POULTRY[type];
    const Icon = info.icon;

    return (
        <button
            type="button"
            onClick={onAdd}
            className={cn(
                'group flex items-center gap-3 rounded-2xl border-2 border-dashed bg-card p-3.5 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                ACCENT[type].add,
            )}
        >
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                    info.chip,
                )}
            >
                <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block font-bold">
                    {t('Add :label', { label: info.label })}
                </span>
                <span className="block text-xs text-muted-foreground">
                    {dayRate.rate === null
                        ? t('No selling rate yet')
                        : `${rateText(type, dayRate.rate)}${
                              dayRate.is_set ? '' : ` · ${t('old rate')}`
                          }`}
                </span>
            </span>
            <Plus className="add-icon size-5 text-muted-foreground transition-colors" />
        </button>
    );
}

/** A type on the order: how much, at what rate, and any discount. */
function TypeLine({
    type,
    index,
    line,
    usual,
    usualKg,
    dayRate,
    errors,
    onChange,
    onRemove,
}: {
    type: PoultryType;
    /** Position among the lines sent to the server. */
    index: number;
    line: Line;
    /** The customer's usual discount on this type, if any. */
    usual: CustomerDiscount | null;
    /** The kg of broiler the customer usually gets for a maund. */
    usualKg: number;
    dayRate: DayRate;
    errors: Record<string, string>;
    onChange: (change: Partial<Line>) => void;
    onRemove: () => void;
}) {
    const info = POULTRY[type];
    const Icon = info.icon;
    const accent = ACCENT[type];
    const w = work(type, line);
    const unit = rateSuffix(type).slice(1);
    const tooMuch =
        line.rate !== '' && (Number(line.discount) || 0) > Number(line.rate);
    const standard =
        line.rate !== '' && line.rate === boxText(type, dayRate.rate);
    const usingUsual =
        usual !== null &&
        usual.per_base > 0 &&
        line.discount === boxText(type, usual.per_base);

    return (
        <div
            className={cn(
                'overflow-hidden rounded-2xl border-2 bg-card',
                accent.border,
            )}
        >
            <input
                type="hidden"
                name={`items[${index}][poultry_type]`}
                value={type}
            />

            {/* Coloured band with the type's name */}
            <div
                className={cn(
                    'flex items-center gap-3 bg-gradient-to-r to-transparent px-4 py-3 rtl:bg-gradient-to-l',
                    accent.band,
                )}
            >
                <span
                    className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-xl shadow-md',
                        accent.icon,
                    )}
                >
                    <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="leading-tight font-bold">{info.label}</p>
                    <p className="text-xs text-muted-foreground">
                        {dayRate.rate === null
                            ? t('No selling rate set yet')
                            : dayRate.is_set
                              ? t("Day's rate :rate", {
                                    rate: rateText(type, dayRate.rate),
                                })
                              : t('Rate of :day: :rate', {
                                    day: formatDayShort(
                                        dayRate.rate_date ?? '',
                                    ),
                                    rate: rateText(type, dayRate.rate),
                                })}
                    </p>
                </div>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={onRemove}
                    className="size-10 shrink-0 rounded-xl text-muted-foreground hover:bg-card hover:text-destructive"
                    aria-label={t('Remove :label', { label: info.label })}
                >
                    <X />
                </Button>
            </div>

            <div className="grid gap-4 p-4 md:grid-cols-3">
                <Field
                    label={t('How much?')}
                    error={errors[`items.${index}.quantity`]}
                >
                    <QuantityInput
                        type={type}
                        name={`items[${index}][quantity]`}
                        unitName={`items[${index}][unit]`}
                        defaultValue={line.quantity}
                        autoFocus={line.quantity === null}
                        onChange={(quantity) => onChange({ quantity })}
                        delivery
                        kgPerMaund={kgPerMaund(line.kg) ?? usualKg}
                    />
                </Field>
                <Field
                    label={t('Rate (:value)', { value: unit })}
                    error={errors[`items.${index}.rate`]}
                    hint={
                        type === 'broiler' && w.rate > 0
                            ? t('= :base per kg', { base: formatRate(w.rate) })
                            : standard
                              ? t('Standard rate')
                              : line.rate === ''
                                ? t("The day's rate is used.")
                                : t('Special rate')
                    }
                >
                    <div className="relative">
                        <RupeePrefix />
                        {/* Saved per kg / per piece. */}
                        <input
                            type="hidden"
                            name={`items[${index}][rate]`}
                            value={line.rate === '' ? '' : w.rate}
                        />
                        <Input
                            data-field={`items.${index}.rate`}
                            aria-label={t('Rate (:value)', { value: unit })}
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0"
                            value={line.rate}
                            onChange={(e) =>
                                onChange({
                                    rate: e.target.value,
                                    rateTouched: true,
                                })
                            }
                            placeholder="0"
                            className={moneyInputClass}
                        />
                    </div>
                </Field>
                <Field
                    label={t('Discount (Rs per :value)', { value: unit })}
                    error={
                        errors[`items.${index}.discount`] ??
                        (tooMuch
                            ? t('The discount cannot be more than the rate.')
                            : undefined)
                    }
                    hint={
                        w.discount > 0
                            ? t('Customer pays :rate', {
                                  rate: rateText(type, w.net),
                              })
                            : t('Optional')
                    }
                >
                    <div className="relative">
                        <BadgePercent className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-status-good" />
                        <input
                            type="hidden"
                            name={`items[${index}][discount]`}
                            value={
                                line.discount === ''
                                    ? ''
                                    : toBaseRate(type, Number(line.discount))
                            }
                        />
                        <Input
                            data-field={`items.${index}.discount`}
                            aria-label={t('Discount (Rs per :value)', {
                                value: unit,
                            })}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={line.discount}
                            onChange={(e) =>
                                onChange({
                                    discount: e.target.value,
                                    discountTouched: true,
                                })
                            }
                            placeholder="0"
                            aria-invalid={tooMuch || undefined}
                            className={cn(
                                moneyInputClass,
                                w.discount > 0 &&
                                    'border-status-good/50 text-status-good-text',
                            )}
                        />
                    </div>
                </Field>
            </div>

            {/* How many kg this customer gets for a maund: theirs by default, can be changed for this order */}
            {type === 'broiler' && (
                <div className="grid gap-2 border-t border-dashed px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <span className="flex min-w-0 flex-1 basis-52 items-center gap-2 text-sm">
                            <Scale
                                className="size-4 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            <span>
                                <span className="block font-semibold">
                                    {t('Kg per maund')}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                    {kgPerMaund(line.kg) === usualKg
                                        ? t("Customer's usual weight")
                                        : t(
                                              'Only for this order. Usually :kg kg.',
                                              { kg: usualKg },
                                          )}
                                </span>
                            </span>
                        </span>
                        <KgPerMaundInput
                            name={`items[${index}][kg_per_maund]`}
                            value={line.kg}
                            onChange={(kg) => onChange({ kg, kgTouched: true })}
                        />
                    </div>
                    {errors[`items.${index}.kg_per_maund`] && (
                        <p className="text-sm font-medium text-destructive">
                            {errors[`items.${index}.kg_per_maund`]}
                        </p>
                    )}
                </div>
            )}

            {/* The customer's usual discount: on by default, easy to take off */}
            {usual && usual.amount > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-dashed bg-status-good/[0.05] px-4 py-2.5 text-sm">
                    <BadgePercent
                        className="size-4 shrink-0 text-status-good"
                        aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 text-muted-foreground">
                        {t("Customer's usual discount")}{' '}
                        <span className="font-bold text-foreground tabular-nums">
                            {discountText(usual)}
                        </span>
                        {usingUsual && (
                            <span className="ms-2 rounded-full bg-status-good/15 px-2 py-0.5 text-xs font-bold text-status-good-text">
                                {t('Applied')}
                            </span>
                        )}
                    </span>
                    {usingUsual ? (
                        <button
                            type="button"
                            onClick={() =>
                                onChange({
                                    discount: '',
                                    discountTouched: true,
                                })
                            }
                            className="flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground hover:bg-card hover:text-destructive"
                        >
                            <X className="size-3.5" />
                            {t('Remove discount')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() =>
                                onChange({
                                    discount: boxText(type, usual.per_base),
                                    discountTouched: false,
                                })
                            }
                            className="flex h-8 items-center gap-1 rounded-lg border border-status-good/40 bg-card px-2.5 text-xs font-semibold text-status-good-text hover:bg-status-good/10"
                        >
                            <Check className="size-3.5" />
                            {t('Use it')}
                        </button>
                    )}
                </div>
            )}

            {/* What this line comes to */}
            {(line.quantity ?? 0) > 0 && w.rate > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t bg-muted/30 px-4 py-2.5 text-sm">
                    <span className="text-muted-foreground tabular-nums">
                        {lineQty(type, line, usualKg)} × {rateText(type, w.net)}
                    </span>
                    {w.saved > 0 && (
                        <span className="rounded-full bg-status-good/12 px-2 py-0.5 text-xs font-bold text-status-good-text tabular-nums">
                            {t(':amount off', {
                                amount: formatRupees(Math.round(w.saved)),
                            })}
                        </span>
                    )}
                    <span className="ms-auto font-bold tabular-nums">
                        {formatRupees(Math.round(w.total))}
                    </span>
                </div>
            )}
        </div>
    );
}

/** The bill so far, in the brand colours. */
function Summary({
    customer,
    active,
    totals,
    deliveryDate,
    today,
}: {
    customer: { name: string; detail: string } | null;
    active: { type: PoultryType; line: Line }[];
    totals: { gross: number; saved: number; total: number };
    deliveryDate: string;
    today: string;
}) {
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
                    <ReceiptText className="size-4" />
                    {t('Order total')}
                </p>
                <p className="relative mt-1 text-3xl font-bold tracking-tight tabular-nums">
                    {formatRupees(Math.round(totals.total))}
                </p>
                <p className="relative mt-2 truncate text-sm text-white/80">
                    {customer ? (
                        <>
                            <span className="font-semibold text-white">
                                {customer.name}
                            </span>
                            {' · '}
                            {deliveryDate === today
                                ? t('Today')
                                : deliveryDate
                                  ? formatDayShort(deliveryDate)
                                  : ''}
                        </>
                    ) : (
                        t('No customer chosen yet')
                    )}
                </p>
            </div>

            {active.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-muted-foreground">
                    {t('Nothing added yet.')}
                </p>
            ) : (
                <ul className="divide-y">
                    {active.map(({ type, line }) => {
                        const w = work(type, line);

                        return (
                            <li
                                key={type}
                                className="flex items-center gap-3 px-5 py-3"
                            >
                                <span
                                    className={cn(
                                        'size-2.5 shrink-0 rounded-full',
                                        POULTRY[type].dot,
                                    )}
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold">
                                        {POULTRY[type].label}
                                    </span>
                                    <span className="block text-xs text-muted-foreground tabular-nums">
                                        {lineQty(type, line)}
                                        {w.rate > 0 &&
                                            ` × ${rateText(type, w.net)}`}
                                    </span>
                                </span>
                                <span className="text-sm font-bold tabular-nums">
                                    {formatRupees(Math.round(w.total))}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}

            {totals.saved > 0 && (
                <dl className="grid gap-1.5 border-t bg-muted/30 px-5 py-3 text-sm">
                    <div className="flex justify-between text-muted-foreground">
                        <dt>{t('Before discount')}</dt>
                        <dd className="tabular-nums">
                            {formatRupees(Math.round(totals.gross))}
                        </dd>
                    </div>
                    <div className="flex justify-between font-semibold text-status-good-text">
                        <dt className="flex items-center gap-1.5">
                            <BadgePercent className="size-4" />
                            {t('Discount')}
                        </dt>
                        <dd className="tabular-nums">
                            − {formatRupees(Math.round(totals.saved))}
                        </dd>
                    </div>
                </dl>
            )}

            {active.length > 0 && (
                <p className="flex items-center gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
                    <CheckCircle2 className="size-4 shrink-0 text-status-good" />
                    {t('The final bill uses what is actually delivered.')}
                </p>
            )}
        </Panel>
    );
}

/** The day's rate is missing for some types: say what happens to the order. */
function RateWarning({
    waiting,
    rates,
}: {
    waiting: PoultryType[];
    rates: Rates;
}) {
    return (
        <div className="flex gap-3 rounded-2xl border border-status-critical/30 bg-status-critical/[0.07] p-4">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-status-critical-text" />
            <div className="min-w-0 text-sm">
                <p className="font-bold text-status-critical-text">
                    {t("The day's selling rate is not set yet")}
                </p>
                <p className="mt-1 text-muted-foreground">
                    {t(
                        'This order will use the last rate for now and show in red. It cannot be given to a driver until the rate is set:',
                    )}
                </p>
                <ul className="mt-2 grid gap-1">
                    {waiting.map((type) => (
                        <li
                            key={type}
                            className="flex items-center gap-2 font-semibold"
                        >
                            <span
                                className={cn(
                                    'size-2 rounded-full',
                                    POULTRY[type].dot,
                                )}
                            />
                            {POULTRY[type].label}
                            <span className="font-normal text-muted-foreground">
                                {rates[type].rate === null
                                    ? t('no rate at all')
                                    : t('using :rate from :day', {
                                          rate: rateText(
                                              type,
                                              rates[type].rate,
                                          ),
                                          day: formatDayShort(
                                              rates[type].rate_date ?? '',
                                          ),
                                      })}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

OrderForm.layout = (props: Props) => ({
    breadcrumbs: [
        { title: t('Orders'), href: ordersIndex() },
        {
            title: props.order ? t('Edit order') : t('New order'),
            href: props.order ? edit(props.order.id) : create(),
        },
    ],
});
