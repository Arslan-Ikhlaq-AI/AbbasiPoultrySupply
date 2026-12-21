import { Head, useForm } from '@inertiajs/react';
import { CheckCircle2, Info, ShoppingCart } from 'lucide-react';
import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Field, TypeBadge } from '@/components/app';
import { DayPicker } from '@/components/public/day-picker';
import { ErrorText, FormCard } from '@/components/public/form-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDayLong } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { formatDeliveryQty, POULTRY_TYPES, UNIT_LABEL } from '@/lib/poultry';
import { store } from '@/routes/customer-form';

type UpcomingOrder = {
    id: number;
    number: string;
    date: string;
    status: string;
    note: string | null;
    /** Not on the way yet: the customer can still change it. */
    editable: boolean;
    /** Quantities in kg / pieces, as stored; trade_quantity as typed in the form. */
    items: {
        poultry_type: PoultryType;
        quantity: number;
        trade_quantity: number;
        /** The kg of broiler they get for a maund. */
        kg_per_maund: number;
    }[];
};

type Props = {
    token: string;
    customer: { name: string; address: string | null };
    today: string;
    defaultDate: string;
    maxDate: string;
    /** Their orders still to come. */
    orders: UpcomingOrder[];
};

const EMPTY: Record<PoultryType, string> = {
    broiler: '',
    breeder: '',
    layer: '',
};

/** The form filled with an order they already have, so they can change it. */
function quantitiesOf(
    order: UpcomingOrder | undefined,
): Record<PoultryType, string> {
    const filled = { ...EMPTY };

    order?.items.forEach((item) => {
        filled[item.poultry_type] = String(item.trade_quantity);
    });

    return filled;
}

/**
 * A customer's own order form, opened from the link we send on WhatsApp.
 * They choose the delivery day and how much of each type they need.
 * One order per day: if they already ordered for that day, the form shows
 * that order and sending it again changes it.
 */
export default function CustomerOrderForm({
    token,
    customer,
    today,
    defaultDate,
    maxDate,
    orders,
}: Props) {
    const [done, setDone] = useState(false);
    const orderOn = (date: string) => orders.find((o) => o.date === date);
    const form = useForm({
        date: defaultDate,
        quantities: quantitiesOf(orderOn(defaultDate)),
        note: orderOn(defaultDate)?.note ?? '',
    });
    const errors = form.errors as Record<string, string | undefined>;
    const existing = orderOn(form.data.date);
    const locked = existing !== undefined && !existing.editable;

    // Changes only when another day (or a changed order) is shown, not on every reload of the page.
    const shownOrder = `${form.data.date}|${JSON.stringify(existing ?? null)}`;

    const filledFromOrder = useRef(existing !== undefined);

    // A day picked (or an order just saved): show that day's order in the form.
    // Moving between days with no order keeps what the customer typed.
    useEffect(() => {
        if (!existing && !filledFromOrder.current) {
            return;
        }

        filledFromOrder.current = existing !== undefined;
        form.setData((data) => ({
            ...data,
            quantities: quantitiesOf(existing),
            note: existing?.note ?? '',
        }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shownOrder]);

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post(store.url(token), {
            preserveScroll: true,
            onSuccess: () => {
                setDone(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            },
        });
    };

    return (
        <>
            <Head title={t('Place your order')} />

            <div className="mb-5">
                <p className="text-sm font-semibold text-muted-foreground">
                    {t('Assalam o Alaikum')}
                </p>
                <h1 className="text-2xl font-bold">{customer.name}</h1>
                {customer.address && (
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        {customer.address}
                    </p>
                )}
                <p className="mt-1 text-sm text-muted-foreground">
                    {t(
                        'Choose the delivery day, fill in how much you need, then press Order. Keep this link for your next orders.',
                    )}
                </p>
            </div>

            {done && (
                <div className="mb-5 flex items-start gap-3 rounded-2xl bg-status-good/12 p-4 text-status-good-text">
                    <CheckCircle2 className="mt-0.5 size-6 shrink-0" />
                    <div>
                        <p className="font-bold">
                            {t('Thank you! Your order is saved.')}
                        </p>
                        <p className="text-sm">
                            {t('We will deliver it on the day you chose.')}
                        </p>
                    </div>
                </div>
            )}

            {orders.length > 0 && <Upcoming orders={orders} />}

            <form onSubmit={submit} className="grid gap-5">
                <FormCard title={t('Delivery day')}>
                    <DayPicker
                        id="date"
                        value={form.data.date}
                        today={today}
                        max={maxDate}
                        onChange={(date) => form.setData('date', date)}
                    />
                    <ErrorText message={errors.date} />
                    {existing && (
                        <p className="mt-3 flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-sm font-semibold">
                            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                            {locked
                                ? t(
                                      'Your order for this day is already on the way. Please call us to change it.',
                                  )
                                : t(
                                      'You already ordered for this day. Change it below and press Update order.',
                                  )}
                        </p>
                    )}
                </FormCard>

                <FormCard
                    title={t('What do you need?')}
                    hint={t('Fill only what you need. Leave the rest empty.')}
                >
                    <div className="grid gap-3">
                        {POULTRY_TYPES.map((info) => (
                            <Field
                                key={info.value}
                                label={info.label}
                                htmlFor={`qty-${info.value}`}
                                error={errors[`quantities.${info.value}`]}
                            >
                                <div className="flex items-center gap-3">
                                    <TypeBadge type={info.value} iconOnly />
                                    <div className="relative flex-1">
                                        <Input
                                            id={`qty-${info.value}`}
                                            type="number"
                                            inputMode="decimal"
                                            min={0}
                                            step="any"
                                            placeholder="0"
                                            disabled={locked}
                                            value={
                                                form.data.quantities[info.value]
                                            }
                                            onChange={(e) =>
                                                form.setData('quantities', {
                                                    ...form.data.quantities,
                                                    [info.value]:
                                                        e.target.value,
                                                })
                                            }
                                            className="h-12 pe-20 text-lg font-bold tabular-nums placeholder:font-normal placeholder:text-muted-foreground/50"
                                        />
                                        <span className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                                            {UNIT_LABEL[info.tradeUnit]}
                                        </span>
                                    </div>
                                </div>
                            </Field>
                        ))}
                    </div>
                    <ErrorText message={errors.quantities} />
                </FormCard>

                <FormCard title={t('Note')}>
                    <Field
                        label={t('Anything we should know?')}
                        htmlFor="note"
                        optional
                        error={errors.note}
                    >
                        <Textarea
                            id="note"
                            rows={2}
                            disabled={locked}
                            value={form.data.note}
                            onChange={(e) =>
                                form.setData('note', e.target.value)
                            }
                            placeholder={t('e.g. deliver before 10 am')}
                        />
                    </Field>
                </FormCard>

                <Button
                    type="submit"
                    disabled={form.processing || locked}
                    className="h-14 rounded-2xl text-lg font-bold shadow-md shadow-primary/20"
                >
                    <ShoppingCart />
                    {form.processing
                        ? t('Sending...')
                        : existing
                          ? t('Update order')
                          : t('Order')}
                </Button>
            </form>
        </>
    );
}

/** Orders still to come, so the customer does not order the same thing twice. */
function Upcoming({ orders }: { orders: UpcomingOrder[] }) {
    return (
        <section className="mb-5 rounded-2xl border bg-card p-4 shadow-card">
            <h2 className="text-base font-bold">{t('Your coming orders')}</h2>
            <ul className="mt-3 grid gap-2">
                {orders.map((order) => (
                    <li key={order.id} className="rounded-xl bg-muted/60 p-3">
                        <p className="flex items-center justify-between gap-2 text-sm font-bold">
                            {formatDayLong(order.date)}
                            <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                {order.number}
                            </span>
                        </p>
                        <ul className="mt-1.5 grid gap-1">
                            {order.items.map((item) => (
                                <li
                                    key={item.poultry_type}
                                    className="flex items-center gap-2 text-sm font-semibold tabular-nums"
                                >
                                    <TypeBadge type={item.poultry_type} />
                                    {formatDeliveryQty(
                                        item.poultry_type,
                                        item.quantity,
                                        item.kg_per_maund,
                                    )}
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ul>
        </section>
    );
}
