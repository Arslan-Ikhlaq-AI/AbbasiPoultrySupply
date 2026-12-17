import { Form, Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowRight,
    Check,
    History,
    Plus,
    Repeat,
    Save,
    Truck,
} from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import SellingRateController from '@/actions/App/Http/Controllers/SellingRateController';
import {
    moneyInputClass,
    Pill,
    PostButton,
    RupeePrefix,
} from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { TripFormDialog } from '@/components/fleet/trip-form-dialog';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { formatDayShort, formatRate, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { groupTrips } from '@/lib/trips';
import {
    formatTradeRate,
    PER_UNIT_LABEL,
    POULTRY,
    toBaseRate,
    toTradeRate,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as driversIndex } from '@/routes/drivers';
import { index as vehiclesIndex } from '@/routes/vehicles';
import type { FleetDriver, FleetVehicle, Trip } from '@/types/app';

export type SetupRate = {
    poultry_type: PoultryType;
    /** The rate in force today: set today, or carried on from an earlier day. */
    rate: number | null;
    /** The day that rate was set. */
    date: string | null;
    set_today: boolean;
    set_by: string | null;
    set_at: string | null;
};

export type Setup = {
    rates: SetupRate[];
    /** The trips delivering today or later. */
    trips: Trip[];
    drivers: FleetDriver[];
    vehicles: FleetVehicle[];
    /** "Same trips as last time", offered while there is none for today. */
    repeat: { date: string; drivers: string[] } | null;
};

/** The rate as it goes in the box: broiler per maund, breeder per kg, layer per piece. */
const asText = ({ poultry_type, rate }: SetupRate) =>
    rate === null ? '' : String(toTradeRate(poultry_type, rate));

/**
 * The two things to do first every morning: set the rate customers pay
 * today, and make today's trips.
 */
export function TodaySetup({
    date,
    setup,
    canEdit,
    onShowHistory,
}: {
    date: string;
    setup: Setup;
    canEdit: boolean;
    onShowHistory: () => void;
}) {
    return (
        <div id="today-setup" className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            {/* Re-mount after a save so the boxes show what was stored. */}
            <TodayRates
                key={setup.rates
                    .map((r) => `${r.rate}-${r.set_today}`)
                    .join('|')}
                date={date}
                rates={setup.rates}
                canEdit={canEdit}
                onShowHistory={onShowHistory}
            />
            <TodayTrips date={date} setup={setup} canEdit={canEdit} />
        </div>
    );
}

function TodayRates({
    date,
    rates,
    canEdit,
    onShowHistory,
}: {
    date: string;
    rates: SetupRate[];
    canEdit: boolean;
    onShowHistory: () => void;
}) {
    // Start from the rate in force, so pressing Save confirms it for today.
    const [values, setValues] = useState<Record<string, string>>(() =>
        Object.fromEntries(rates.map((r) => [r.poultry_type, asText(r)])),
    );

    const allSet = rates.every((r) => r.set_today);
    const edited = rates.some((r) => values[r.poultry_type] !== asText(r));

    return (
        <Panel className="xl:col-span-3">
            <PanelHeader
                title={t("Today's selling rate")}
                description={t(
                    'The standard price customers pay today. Every order for today uses it.',
                )}
                action={
                    allSet ? (
                        <Pill tone="good" icon={Check}>
                            {t('Set for today')}
                        </Pill>
                    ) : (
                        <Pill tone="warning" icon={AlertTriangle}>
                            {t('Not set for today')}
                        </Pill>
                    )
                }
            />

            <Form
                {...SellingRateController.store.form()}
                options={{ preserveScroll: true }}
                className="flex flex-1 flex-col"
            >
                {({ processing, errors }) => (
                    <>
                        <input type="hidden" name="rate_date" value={date} />

                        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 sm:p-6">
                            {rates.map((rate) => (
                                <RateBox
                                    key={rate.poultry_type}
                                    rate={rate}
                                    value={values[rate.poultry_type]}
                                    onChange={(value) =>
                                        setValues((v) => ({
                                            ...v,
                                            [rate.poultry_type]: value,
                                        }))
                                    }
                                    error={errors[`rates.${rate.poultry_type}`]}
                                    canEdit={canEdit}
                                />
                            ))}
                        </div>

                        <div className="mt-auto flex flex-wrap items-center gap-3 px-4 pb-4 sm:px-6 sm:pb-6">
                            {canEdit && (
                                <Button
                                    type="submit"
                                    disabled={processing || (allSet && !edited)}
                                    className="h-12 rounded-xl px-6 text-base font-bold"
                                >
                                    {processing ? (
                                        <Spinner />
                                    ) : allSet && !edited ? (
                                        <Check />
                                    ) : (
                                        <Save />
                                    )}
                                    {allSet && !edited
                                        ? t('Saved for today')
                                        : t("Save today's rates")}
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                onClick={onShowHistory}
                                className="h-12 rounded-xl px-5 font-semibold"
                            >
                                <History />
                                {t('Rate history')}
                            </Button>
                            <InputError message={errors.rates} />
                        </div>
                    </>
                )}
            </Form>
        </Panel>
    );
}

function RateBox({
    rate,
    value,
    onChange,
    error,
    canEdit,
}: {
    rate: SetupRate;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    canEdit: boolean;
}) {
    const info = POULTRY[rate.poultry_type];
    const Icon = info.icon;
    const id = `today-rate-${rate.poultry_type}`;
    const base =
        value === '' ? null : toBaseRate(rate.poultry_type, Number(value));
    const changed = value !== asText(rate);

    return (
        <div
            className={cn(
                'grid content-start gap-2 rounded-xl border-2 p-3',
                rate.set_today && !changed
                    ? 'border-status-good/30 bg-status-good/[0.05]'
                    : 'border-brand-orange/40 bg-brand-orange/[0.04]',
            )}
        >
            <label htmlFor={id} className="flex items-center gap-2.5">
                <span
                    className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg',
                        info.chip,
                    )}
                >
                    <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                    <span className="block leading-tight font-bold">
                        {info.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                        {PER_UNIT_LABEL[info.tradeUnit]}
                    </span>
                </span>
            </label>

            <div className="relative">
                <RupeePrefix />
                <Input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    readOnly={!canEdit}
                    placeholder="0"
                    aria-invalid={error ? true : undefined}
                    className={cn(moneyInputClass, 'bg-background')}
                />
                {/* Saved per kg / per piece. */}
                <input
                    type="hidden"
                    name={`rates[${rate.poultry_type}]`}
                    value={base ?? ''}
                />
            </div>

            {/* What a maund of broiler comes to per kg. */}
            {info.tradeUnit === 'maund' && base !== null && base > 0 && (
                <p className="text-xs font-semibold text-muted-foreground tabular-nums">
                    {t('= :base per kg', { base: formatRate(base) })}
                </p>
            )}

            <RateStatus rate={rate} changed={changed} />
            <InputError message={error} />
        </div>
    );
}

function RateStatus({ rate, changed }: { rate: SetupRate; changed: boolean }) {
    if (changed && rate.rate !== null) {
        return (
            <p className="text-xs font-semibold text-brand-orange">
                {t('Was :rate · not saved yet', {
                    rate: formatTradeRate(rate.poultry_type, rate.rate),
                })}
            </p>
        );
    }

    if (rate.set_today) {
        return (
            <p className="flex items-center gap-1 text-xs font-semibold text-status-good-text">
                <Check className="size-3.5 shrink-0" />
                {rate.set_by && rate.set_at
                    ? t('Set today by :name at :time', {
                          name: rate.set_by,
                          time: formatTime(rate.set_at),
                      })
                    : t('Set today')}
            </p>
        );
    }

    if (rate.date) {
        return (
            <p className="text-xs font-semibold text-status-warning-text">
                {t('Rate from :date. Check it and save.', {
                    date: formatDayShort(rate.date),
                })}
            </p>
        );
    }

    return (
        <p className="text-xs font-semibold text-status-warning-text">
            {t('No rate yet')}
        </p>
    );
}

/** Today's trips and the ones already made for later days, with "New trip". */
function TodayTrips({
    date,
    setup,
    canEdit,
}: {
    date: string;
    setup: Setup;
    canEdit: boolean;
}) {
    const [making, setMaking] = useState(false);
    const groups = groupTrips(setup.trips);
    const today = groups.filter((group) => group[0].date === date);
    const missing = setup.drivers.length === 0 || setup.vehicles.length === 0;

    return (
        <Panel className="xl:col-span-2">
            <PanelHeader
                title={t("Today's trips")}
                description={t(
                    'A trip has its dates, one vehicle and its driver(s).',
                )}
                action={
                    today.length > 0 ? (
                        <Pill tone="good" icon={Truck}>
                            {today.length === 1
                                ? t('1 trip')
                                : t(':count trips', { count: today.length })}
                        </Pill>
                    ) : (
                        <Pill tone="warning" icon={AlertTriangle}>
                            {t('No trip yet')}
                        </Pill>
                    )
                }
            />

            <div className="grid gap-3 p-4 sm:p-6">
                {groups.length > 0 && (
                    <ul className="grid max-h-96 gap-2 overflow-y-auto">
                        {groups.map((group) => (
                            <TripLine
                                key={group[0].id}
                                group={group}
                                isToday={group[0].date === date}
                                canEdit={canEdit}
                            />
                        ))}
                    </ul>
                )}

                {canEdit && today.length === 0 && setup.repeat && (
                    <PostButton
                        action={AssignmentController.repeat.form()}
                        data={{ trip_date: date }}
                        variant="outline"
                        className="h-auto justify-start gap-3 rounded-xl border-2 border-dashed border-brand-orange/50 p-3 text-start whitespace-normal hover:bg-brand-orange/[0.06]"
                    >
                        <Repeat className="size-5 shrink-0 text-brand-orange" />
                        <span className="min-w-0 flex-1">
                            <span className="block font-bold">
                                {t('Same trips as :date', {
                                    date: formatDayShort(setup.repeat.date),
                                })}
                            </span>
                            <span className="block truncate text-xs font-medium text-muted-foreground">
                                {setup.repeat.drivers.join(', ')}
                            </span>
                        </span>
                    </PostButton>
                )}

                {canEdit &&
                    (missing ? (
                        <p className="rounded-xl bg-muted p-3 text-sm">
                            {t('No drivers or vehicles yet.')}{' '}
                            <Link
                                href={
                                    setup.drivers.length === 0
                                        ? driversIndex()
                                        : vehiclesIndex()
                                }
                                className="font-semibold text-brand-orange underline underline-offset-2"
                            >
                                {t('Add them in Configuration')}
                            </Link>
                        </p>
                    ) : (
                        <Button
                            type="button"
                            onClick={() => setMaking(true)}
                            className="h-12 rounded-xl text-base font-bold"
                        >
                            <Plus />
                            {t('New trip')}
                        </Button>
                    ))}

                {!canEdit && groups.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        {t('No trip made for today.')}
                    </p>
                )}
            </div>

            {canEdit && groups.length > 0 && (
                <div className="mt-auto px-4 pb-4 sm:px-6 sm:pb-6">
                    <Link
                        href={assignmentsIndex()}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-brand-orange hover:underline"
                    >
                        {t('Give vendors and orders to the trips')}
                        <ArrowRight className="size-4 rtl:rotate-180" />
                    </Link>
                </div>
            )}

            {canEdit && (
                <TripFormDialog
                    open={making}
                    onOpenChange={setMaking}
                    trip={null}
                    date={date}
                    today={date}
                    drivers={setup.drivers}
                    vehicles={setup.vehicles}
                    trips={setup.trips}
                />
            )}
        </Panel>
    );
}

function TripLine({
    group,
    isToday,
    canEdit,
}: {
    /** The drivers of one trip, in shift order. */
    group: Trip[];
    isToday: boolean;
    canEdit: boolean;
}) {
    const [first] = group;
    const content = (
        <>
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-lg text-white',
                    isToday ? 'bg-status-good' : 'bg-brand-blue',
                )}
            >
                <Truck className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-bold">
                    {t('Trip :number', { number: first.trip_number ?? 1 })}
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs tabular-nums">
                        {first.vehicle.plate_number}
                    </span>
                </span>
                <span className="block truncate text-sm font-semibold">
                    {group.map((row) => row.driver.name).join(' → ')}
                </span>
                <span className="block text-xs text-muted-foreground">
                    {t('Created :date', {
                        date: formatDayShort(first.created_date),
                    })}
                    {' · '}
                    {t('Delivers :date', { date: formatDayShort(first.date) })}
                </span>
            </span>
        </>
    );
    const look = cn(
        'flex items-center gap-3 rounded-xl border-2 p-2.5',
        isToday
            ? 'border-status-good/30 bg-status-good/[0.05]'
            : 'border-border',
    );

    return (
        <li>
            {canEdit ? (
                <Link
                    href={assignmentsIndex.url({ query: { date: first.date } })}
                    className={cn(look, 'transition-colors hover:bg-muted/60')}
                >
                    {content}
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </Link>
            ) : (
                <div className={look}>{content}</div>
            )}
        </li>
    );
}
