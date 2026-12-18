import { Head, useForm } from '@inertiajs/react';
import { CheckCircle2, Info, MapPin, Send } from 'lucide-react';
import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import {
    Field,
    moneyInputClass,
    RupeePrefix,
    TypeBadge,
} from '@/components/app';
import { DayPicker } from '@/components/public/day-picker';
import { ErrorText, FormCard as Card } from '@/components/public/form-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDayLong, formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { PER_UNIT_LABEL, POULTRY_TYPES, rateText } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { store } from '@/routes/vendor-form';
import type { Farm } from '@/types/app';

type SentRate = {
    date: string;
    poultry_type: PoultryType;
    /** Rs per kg, or per piece for layer. */
    rate: number;
    /** As typed in the form: per maund for broiler. */
    trade_rate: number;
    quantity: number | null;
    farm: Farm | null;
};

type Props = {
    token: string;
    vendor: { name: string };
    today: string;
    /** The day we buy at the rate: normally tomorrow. */
    defaultDate: string;
    maxDate: string;
    /** The farm they sent us to last time. */
    farm: Farm | null;
    /** What they already sent for today and the coming days. */
    sent: SentRate[];
};

type RateRow = { rate: string; quantity: string };

const EMPTY_RATES: Record<PoultryType, RateRow> = {
    broiler: { rate: '', quantity: '' },
    breeder: { rate: '', quantity: '' },
    layer: { rate: '', quantity: '' },
};

/** The form filled with what they already sent for a day, so they can change it. */
function ratesOf(rates: SentRate[]): Record<PoultryType, RateRow> {
    const filled = { ...EMPTY_RATES };

    rates.forEach((r) => {
        filled[r.poultry_type] = {
            rate: String(r.trade_rate),
            quantity: r.quantity === null ? '' : String(r.quantity),
        };
    });

    return filled;
}

/**
 * A vendor's own rate form, opened from the link we send on WhatsApp.
 * They type the day's rate (broiler per maund) and the farm to collect from.
 * One rate per day: if they already sent one for that day, the form shows it
 * and sending again changes it.
 */
export default function VendorRateForm({
    token,
    vendor,
    today,
    defaultDate,
    maxDate,
    farm,
    sent,
}: Props) {
    const [done, setDone] = useState(false);
    const sentOn = (date: string) => sent.filter((r) => r.date === date);
    const form = useForm({
        date: defaultDate,
        rates: ratesOf(sentOn(defaultDate)),
        farm_name: farm?.name ?? '',
        farm_address: farm?.address ?? '',
        farm_phone: farm?.phone_display ?? '',
        note: '',
    });
    const errors = form.errors as Record<string, string | undefined>;
    const daySent = sentOn(form.data.date);
    const hasSent = daySent.length > 0;

    // Changes only when another day (or a changed rate) is shown, not on every reload of the page.
    const shownRates = `${form.data.date}|${JSON.stringify(daySent)}`;
    const filledFromSent = useRef(hasSent);

    // A day picked (or a rate just saved): show what they sent for that day.
    // Moving between days with nothing sent keeps what the vendor typed.
    useEffect(() => {
        if (!hasSent && !filledFromSent.current) {
            return;
        }

        filledFromSent.current = hasSent;
        const dayFarm = daySent.find((r) => r.farm)?.farm;
        form.setData((data) => ({
            ...data,
            rates: ratesOf(daySent),
            ...(dayFarm
                ? {
                      farm_name: dayFarm.name ?? '',
                      farm_address: dayFarm.address ?? '',
                      farm_phone: dayFarm.phone_display ?? '',
                  }
                : {}),
        }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shownRates]);

    const setRate = (type: PoultryType, key: keyof RateRow, value: string) =>
        form.setData('rates', {
            ...form.data.rates,
            [type]: { ...form.data.rates[type], [key]: value },
        });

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
            <Head title={t('Send your rate')} />

            <div className="mb-5">
                <p className="text-sm font-semibold text-muted-foreground">
                    {t('Assalam o Alaikum')}
                </p>
                <h1 className="text-2xl font-bold">{vendor.name}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    {t(
                        'Fill in your rate and the farm, then press Send. You can open this link again to change it.',
                    )}
                </p>
            </div>

            {done && (
                <div className="mb-5 flex items-start gap-3 rounded-2xl bg-status-good/12 p-4 text-status-good-text">
                    <CheckCircle2 className="mt-0.5 size-6 shrink-0" />
                    <div>
                        <p className="font-bold">
                            {t('Thank you! Your rate is saved.')}
                        </p>
                        <p className="text-sm">
                            {t('We will call you if we buy from you.')}
                        </p>
                    </div>
                </div>
            )}

            {sent.length > 0 && <SentRates sent={sent} />}

            <form onSubmit={submit} className="grid gap-5">
                <Card title={t('Rate for which day?')}>
                    <DayPicker
                        id="date"
                        value={form.data.date}
                        today={today}
                        max={maxDate}
                        onChange={(date) => form.setData('date', date)}
                    />
                    <ErrorText message={errors.date} />
                    {hasSent && (
                        <p className="mt-3 flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-sm font-semibold">
                            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                            {t(
                                'You already sent a rate for this day. Change it below and press Update rate.',
                            )}
                        </p>
                    )}
                </Card>

                <Card
                    title={t('Your rate')}
                    hint={t('Fill only what you have. Leave the rest empty.')}
                >
                    <div className="grid gap-4">
                        {POULTRY_TYPES.map((info) => (
                            <div
                                key={info.value}
                                className="grid gap-3 rounded-xl border p-3"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <TypeBadge type={info.value} />
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        {PER_UNIT_LABEL[info.tradeUnit]}
                                    </span>
                                </div>
                                <div className="grid grid-cols-[3fr_2fr] gap-3">
                                    <Field
                                        label={t('Rate')}
                                        htmlFor={`rate-${info.value}`}
                                        error={
                                            errors[`rates.${info.value}.rate`]
                                        }
                                    >
                                        <div className="relative">
                                            <RupeePrefix />
                                            <Input
                                                id={`rate-${info.value}`}
                                                type="number"
                                                inputMode="decimal"
                                                min={1}
                                                step="any"
                                                placeholder={
                                                    info.value === 'broiler'
                                                        ? '20800'
                                                        : info.value ===
                                                            'breeder'
                                                          ? '410'
                                                          : '350'
                                                }
                                                value={
                                                    form.data.rates[info.value]
                                                        .rate
                                                }
                                                onChange={(e) =>
                                                    setRate(
                                                        info.value,
                                                        'rate',
                                                        e.target.value,
                                                    )
                                                }
                                                className={cn(
                                                    moneyInputClass,
                                                    'placeholder:font-normal placeholder:text-muted-foreground/50',
                                                )}
                                            />
                                        </div>
                                    </Field>
                                    <Field
                                        label={t('Birds available')}
                                        htmlFor={`qty-${info.value}`}
                                        optional
                                        error={
                                            errors[
                                                `rates.${info.value}.quantity`
                                            ]
                                        }
                                    >
                                        <Input
                                            id={`qty-${info.value}`}
                                            type="number"
                                            inputMode="numeric"
                                            min={0}
                                            step={1}
                                            value={
                                                form.data.rates[info.value]
                                                    .quantity
                                            }
                                            onChange={(e) =>
                                                setRate(
                                                    info.value,
                                                    'quantity',
                                                    e.target.value,
                                                )
                                            }
                                            className="h-12 text-lg tabular-nums"
                                        />
                                    </Field>
                                </div>
                            </div>
                        ))}
                    </div>
                    <ErrorText message={errors.rates} />
                </Card>

                <Card
                    title={t('Farm to collect from')}
                    hint={t('Where our driver should go for the birds.')}
                >
                    <div className="grid gap-4">
                        <Field
                            label={t('Farm name')}
                            htmlFor="farm_name"
                            error={errors.farm_name}
                        >
                            <Input
                                id="farm_name"
                                value={form.data.farm_name}
                                onChange={(e) =>
                                    form.setData('farm_name', e.target.value)
                                }
                                placeholder="Al-Noor Poultry Farm"
                                className="h-12"
                                required
                            />
                        </Field>
                        <Field
                            label={t('Farm address')}
                            htmlFor="farm_address"
                            error={errors.farm_address}
                        >
                            <Input
                                id="farm_address"
                                value={form.data.farm_address}
                                onChange={(e) =>
                                    form.setData('farm_address', e.target.value)
                                }
                                placeholder="Sheikhupura Road"
                                className="h-12"
                                required
                            />
                        </Field>
                        <Field
                            label={t('Farm contact number')}
                            htmlFor="farm_phone"
                            optional
                            error={errors.farm_phone}
                        >
                            <Input
                                id="farm_phone"
                                type="tel"
                                inputMode="tel"
                                dir="ltr"
                                value={form.data.farm_phone}
                                onChange={(e) =>
                                    form.setData('farm_phone', e.target.value)
                                }
                                placeholder="0300 1234567"
                                className="h-12"
                            />
                        </Field>
                        <Field
                            label={t('Note')}
                            htmlFor="note"
                            optional
                            error={errors.note}
                        >
                            <Textarea
                                id="note"
                                rows={2}
                                value={form.data.note}
                                onChange={(e) =>
                                    form.setData('note', e.target.value)
                                }
                                placeholder={t('e.g. ready after 4 pm')}
                            />
                        </Field>
                    </div>
                </Card>

                <Button
                    type="submit"
                    disabled={form.processing}
                    className="h-14 rounded-2xl text-lg font-bold shadow-md shadow-primary/20"
                >
                    <Send />
                    {form.processing
                        ? t('Sending...')
                        : hasSent
                          ? t('Update rate')
                          : t('Send rate')}
                </Button>
            </form>
        </>
    );
}

/** What the vendor already sent, so they can check it. */
function SentRates({ sent }: { sent: SentRate[] }) {
    const days = [...new Set(sent.map((r) => r.date))];

    return (
        <section className="mb-5 rounded-2xl border bg-card p-4 shadow-card">
            <h2 className="text-base font-bold">{t('Rates you sent')}</h2>
            <div className="mt-3 grid gap-3">
                {days.map((day) => {
                    const rates = sent.filter((r) => r.date === day);
                    const farm = rates.find((r) => r.farm)?.farm;

                    return (
                        <div key={day} className="rounded-xl bg-muted/60 p-3">
                            <p className="text-sm font-bold">
                                {formatDayLong(day)}
                            </p>
                            <ul className="mt-2 grid gap-1.5">
                                {rates.map((r) => (
                                    <li
                                        key={r.poultry_type}
                                        className="flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums"
                                    >
                                        <TypeBadge type={r.poultry_type} />
                                        {rateText(r.poultry_type, r.rate)}
                                        {r.quantity !== null && (
                                            <span className="text-xs text-muted-foreground">
                                                {t(':quantity birds', {
                                                    quantity: formatNumber(
                                                        r.quantity,
                                                    ),
                                                })}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            {farm && (
                                <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-brand-orange" />
                                    {[
                                        farm.name,
                                        farm.address,
                                        farm.phone_display,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
