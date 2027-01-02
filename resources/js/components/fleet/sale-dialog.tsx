import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import {
    Field,
    FormDialog,
    moneyInputClass,
    QuantityInput,
    RupeePrefix,
    Segmented,
    TypeBadge,
} from '@/components/app';
import type { TripWithTasks } from '@/components/fleet/trip-card';
import InputError from '@/components/input-error';
import { CustomerPicker } from '@/components/orders/customer-picker';
import { RateInput } from '@/components/purchasing/rate-input';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, rateText, toTradeRate } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';

/** A regular customer, as the list for a sale on the way gives them. */
type SaleCustomer = {
    id: number;
    name: string;
    phone_display: string;
    area: string | null;
    kg_per_maund: number;
    /** Rs off per kg / piece. */
    discounts: Record<PoultryType, number>;
    /** mine = still to deliver on this trip; elsewhere = with another driver or at the office. */
    order_today: 'mine' | 'elsewhere' | 'delivered' | null;
};

type SaleOptions = {
    customers: SaleCustomer[];
    /** The day's rates per kg / piece. */
    rates: Record<PoultryType, number | null>;
};

const METHODS = [
    { value: 'cash', label: t('Cash') },
    { value: 'easypaisa', label: t('Easypaisa') },
    { value: 'jazzcash', label: t('JazzCash') },
];

/**
 * Somebody bought from the vehicle on the way: a regular customer, or a new
 * one with a name and number. The birds are handed over there and then, so it
 * is saved as delivered with the money received. The same as "New order" in
 * the driver's app, for when the office types it in.
 */
export function SaleDialog({
    trip,
    onClose,
}: {
    trip: TripWithTasks;
    onClose: () => void;
}) {
    const [options, setOptions] = useState<SaleOptions | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [who, setWho] = useState<'regular' | 'new'>('regular');
    const [chosen, setChosen] = useState<SaleCustomer | null>(null);
    const [sold, setSold] = useState<Partial<Record<PoultryType, number>>>({});
    const [rates, setRates] = useState<Partial<Record<PoultryType, number>>>(
        {},
    );
    const [method, setMethod] = useState('cash');
    // The same for every try: pressing Save twice saves one sale.
    const [ref] = useState(
        () =>
            `office-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    );

    useEffect(() => {
        const stop = new AbortController();

        fetch(AssignmentController.saleOptions.url(trip.id), {
            headers: { Accept: 'application/json' },
            signal: stop.signal,
        })
            .then(async (response) => {
                const body = await response.json();

                if (response.ok) {
                    setOptions(body as SaleOptions);
                } else {
                    setLoadError(body.message ?? t('Something went wrong.'));
                }
            })
            .catch(() => {
                if (!stop.signal.aborted) {
                    setLoadError(t('No connection. Try again.'));
                }
            });

        return () => stop.abort();
    }, [trip.id]);

    const onVehicle = trip.left.filter((row) => row.quantity >= 0.01);
    const lines = onVehicle.filter((row) => (sold[row.poultry_type] ?? 0) > 0);
    const rateOf = (type: PoultryType) =>
        rates[type] ?? options?.rates[type] ?? null;
    const bill = lines.reduce(
        (sum, row) =>
            sum +
            (sold[row.poultry_type] ?? 0) *
                Math.max(
                    0,
                    (rateOf(row.poultry_type) ?? 0) -
                        (who === 'regular'
                            ? (chosen?.discounts[row.poultry_type] ?? 0)
                            : 0),
                ),
        0,
    );
    const tooMuch = onVehicle.find(
        (row) => (sold[row.poultry_type] ?? 0) > row.quantity + 0.01,
    );
    const onThisTrip = who === 'regular' && chosen?.order_today === 'mine';

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={t('Sold on the way')}
            description={t(
                ':label. Somebody bought from this vehicle on the way. It is handed over now, so it is saved as delivered.',
                { label: trip.label },
            )}
            action={AssignmentController.sell.form(trip.id)}
            submitLabel={t('Save sale')}
            canSubmit={
                options !== null &&
                lines.length > 0 &&
                !tooMuch &&
                !onThisTrip &&
                (who === 'new' || chosen !== null)
            }
            wide
        >
            {(errors) =>
                options === null ? (
                    <SaleLoading error={loadError} />
                ) : (
                    <>
                        <input type="hidden" name="trip_id" value={trip.id} />
                        <input type="hidden" name="client_ref" value={ref} />

                        {/* Who bought */}
                        <div className="grid gap-3">
                            <Segmented
                                label={t('Who bought')}
                                value={who}
                                onChange={(value) => {
                                    setWho(value);
                                    setChosen(null);
                                }}
                                options={[
                                    {
                                        value: 'regular',
                                        label: t('Regular customer'),
                                    },
                                    { value: 'new', label: t('New customer') },
                                ]}
                                className="w-fit"
                            />

                            {who === 'regular' ? (
                                <div className="grid gap-2">
                                    <CustomerPicker
                                        customers={options.customers}
                                        onChange={setChosen}
                                        emptyText={t(
                                            'No regular customer found. Choose "New customer" and type the name and number.',
                                        )}
                                    />
                                    {onThisTrip && (
                                        <Note>
                                            {t(
                                                'This customer has an order on this trip that is not delivered yet. Deliver or change that order on the Orders page instead.',
                                            )}
                                        </Note>
                                    )}
                                    {chosen?.order_today === 'elsewhere' && (
                                        <Note>
                                            {t(
                                                'They already have an order today that is not on this trip. This sale is extra.',
                                            )}
                                        </Note>
                                    )}
                                    {chosen?.order_today === 'delivered' && (
                                        <Note>
                                            {t(
                                                'Already delivered to today. This sale is extra.',
                                            )}
                                        </Note>
                                    )}
                                    <InputError message={errors.customer_id} />
                                </div>
                            ) : (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <Field
                                        label={t('Name')}
                                        htmlFor="sale-name"
                                        error={errors['customer.name']}
                                    >
                                        <Input
                                            id="sale-name"
                                            name="customer[name]"
                                            required
                                            autoFocus
                                            className="h-12 text-base"
                                        />
                                    </Field>
                                    <Field
                                        label={t('Phone number')}
                                        htmlFor="sale-phone"
                                        error={errors['customer.phone']}
                                        hint={t(
                                            'Saved as a random customer. The same number next time is the same customer.',
                                        )}
                                    >
                                        <Input
                                            id="sale-phone"
                                            name="customer[phone]"
                                            type="tel"
                                            inputMode="tel"
                                            required
                                            placeholder="0300 1234567"
                                            className="h-12 text-base"
                                        />
                                    </Field>
                                </div>
                            )}
                        </div>

                        {/* What was sold, from what is on the vehicle */}
                        <div className="grid gap-3">
                            <p className="text-sm font-semibold">
                                {t('What was sold')}
                            </p>
                            {onVehicle.length === 0 && (
                                <Note>
                                    {t(
                                        'Nothing is on this vehicle now. Collect from a vendor or load from the warehouse first.',
                                    )}
                                </Note>
                            )}
                            {onVehicle.map((row) => {
                                const type = row.poultry_type;
                                const index = lines.findIndex(
                                    (line) => line.poultry_type === type,
                                );
                                // Only lines with a quantity are part of the sale.
                                const name = (field: string) =>
                                    index === -1
                                        ? `unused[${type}][${field}]`
                                        : `items[${index}][${field}]`;
                                const dayRate = options.rates[type] ?? null;

                                return (
                                    <div
                                        key={type}
                                        className="grid gap-3 rounded-xl border p-3.5 sm:grid-cols-2"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                                            <TypeBadge type={type} />
                                            <span className="text-xs font-semibold text-muted-foreground">
                                                {t(
                                                    'On the vehicle: :quantity',
                                                    {
                                                        quantity:
                                                            formatDeliveryQty(
                                                                type,
                                                                row.quantity,
                                                                chosen?.kg_per_maund,
                                                            ),
                                                    },
                                                )}
                                            </span>
                                        </div>
                                        {index !== -1 && (
                                            <input
                                                type="hidden"
                                                name={name('poultry_type')}
                                                value={type}
                                            />
                                        )}
                                        <Field
                                            label={t('Quantity')}
                                            htmlFor={`sale-qty-${type}`}
                                            error={
                                                errors[
                                                    `items.${index}.quantity`
                                                ]
                                            }
                                        >
                                            <QuantityInput
                                                id={`sale-qty-${type}`}
                                                type={type}
                                                name={name('quantity')}
                                                unitName={name('unit')}
                                                required={false}
                                                delivery
                                                kgPerMaund={
                                                    chosen?.kg_per_maund
                                                }
                                                onChange={(base) =>
                                                    setSold((all) => ({
                                                        ...all,
                                                        [type]: base ?? 0,
                                                    }))
                                                }
                                            />
                                        </Field>
                                        <Field
                                            label={t('Rate')}
                                            htmlFor={`sale-rate-${type}`}
                                            error={
                                                errors[`items.${index}.rate`]
                                            }
                                            hint={
                                                dayRate === null
                                                    ? t(
                                                          'No rate is set for today: type the rate.',
                                                      )
                                                    : t(
                                                          "Empty = today's rate, :rate.",
                                                          {
                                                              rate: rateText(
                                                                  type,
                                                                  dayRate,
                                                              ),
                                                          },
                                                      )
                                            }
                                        >
                                            <RateInput
                                                id={`sale-rate-${type}`}
                                                type={type}
                                                name={name('rate')}
                                                submitBase
                                                required={false}
                                                min={0}
                                                placeholder={
                                                    dayRate === null
                                                        ? undefined
                                                        : String(
                                                              toTradeRate(
                                                                  type,
                                                                  dayRate,
                                                              ),
                                                          )
                                                }
                                                onChange={(base) =>
                                                    setRates((all) => {
                                                        const next = { ...all };

                                                        if (base === null) {
                                                            delete next[type];
                                                        } else {
                                                            next[type] = base;
                                                        }

                                                        return next;
                                                    })
                                                }
                                            />
                                        </Field>
                                    </div>
                                );
                            })}
                            {tooMuch && (
                                <Note>
                                    {t(
                                        'More than is on the vehicle. Only what is on it can be sold.',
                                    )}
                                </Note>
                            )}
                            <InputError message={errors.items} />
                        </div>

                        {/* The money */}
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field
                                label={t('Bill')}
                                htmlFor="sale-bill"
                                optional
                                error={errors.bill_amount}
                                hint={t(
                                    'Leave empty: the bill is :amount (quantity x rate).',
                                    { amount: formatRupees(bill) },
                                )}
                            >
                                <div className="relative">
                                    <RupeePrefix />
                                    <Input
                                        id="sale-bill"
                                        name="bill_amount"
                                        type="number"
                                        inputMode="decimal"
                                        step="0.01"
                                        min="0"
                                        placeholder={String(Math.round(bill))}
                                        className={moneyInputClass}
                                    />
                                </div>
                            </Field>
                            <Field
                                label={t('Money received now')}
                                htmlFor="sale-money"
                                error={errors.amount_collected}
                                hint={t(
                                    'What is not paid now stays on the customer as owed.',
                                )}
                            >
                                <div className="relative">
                                    <RupeePrefix />
                                    <Input
                                        id="sale-money"
                                        name="amount_collected"
                                        type="number"
                                        inputMode="decimal"
                                        step="0.01"
                                        min="0"
                                        placeholder="0"
                                        className={moneyInputClass}
                                    />
                                </div>
                            </Field>
                            <Field label={t('Paid by')} error={errors.method}>
                                <input
                                    type="hidden"
                                    name="method"
                                    value={method}
                                />
                                <Segmented
                                    label={t('Paid by')}
                                    value={method}
                                    onChange={setMethod}
                                    options={METHODS}
                                    className="h-12 w-fit"
                                />
                            </Field>
                            <Field
                                label={t('Note')}
                                htmlFor="sale-note"
                                optional
                                error={errors.note}
                            >
                                <Input
                                    id="sale-note"
                                    name="note"
                                    maxLength={500}
                                    className="h-12 text-base"
                                />
                            </Field>
                        </div>
                    </>
                )
            }
        </FormDialog>
    );
}

/** Shown in place of the form while the customers load, or when that failed. */
function SaleLoading({ error }: { error: string | null }) {
    return error ? (
        <Note>{error}</Note>
    ) : (
        <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Spinner />
            {t('Loading the customers…')}
        </p>
    );
}

function Note({ children }: { children: string }) {
    return (
        <p className="flex items-start gap-2 rounded-lg bg-status-warning/15 px-3 py-2 text-sm font-semibold text-status-warning-text">
            <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
            />
            {children}
        </p>
    );
}
