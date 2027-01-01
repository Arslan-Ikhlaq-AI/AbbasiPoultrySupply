import {
    AlertTriangle,
    ArrowDownToLine,
    ArrowUp,
    CheckCircle2,
    Split,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import { Field, FormDialog, Segmented } from '@/components/app';
import type { TripWithTasks } from '@/components/fleet/trip-card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { t } from '@/lib/i18n';
import { formatQty, KG_PER_MAUND } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { tripLabel } from '@/lib/trips';
import { cn } from '@/lib/utils';

type Way = 'split' | 'pickup' | 'whole';
type Line = {
    poultry_type: PoultryType;
    quantity: number;
    kg_per_maund: number;
};
type PlanOrder = {
    order_id: number;
    number: string;
    customer: string;
    items: Line[];
};
type Plan = {
    trips: {
        trip_id: number;
        label: string;
        limit: number;
        before: number;
        total: number;
        stops: (PlanOrder & { part: 'first' | 'rest' | null })[];
    }[];
    cuts: (Omit<PlanOrder, 'number'> & {
        how: 'split' | 'pickup';
        from: string;
        to: string;
    })[];
    left: PlanOrder[];
    order_ids: number[];
};
type Row = { trip: TripWithTasks; on: boolean; maund: string };

const ways = (): { value: Way; label: string }[] => [
    { value: 'split', label: t('Split') },
    { value: 'pickup', label: t('Take on the road') },
    { value: 'whole', label: t('Keep whole') },
];

const itemsText = (items: Line[]) =>
    items.map((i) => formatQty(i.poultry_type, i.quantity)).join(', ');

/**
 * Shares the orders nobody has yet over the trips, in route order. The office
 * says how much each vehicle can bring, sees who would get what, and gives it.
 * Show it only while it is open: it starts with the trips as they are then.
 */
export function ShareOrdersDialog({
    onClose,
    trips,
    date,
}: {
    onClose: () => void;
    /** The trips of the day that are still running. */
    trips: TripWithTasks[];
    date: string;
}) {
    const [rows, setRows] = useState<Row[]>(() =>
        trips.map((trip) => ({
            trip,
            // Drivers who share a vehicle share its room: start with the first one.
            on:
                trip.load.limit !== null &&
                !trips.some(
                    (o) =>
                        o.vehicle.id === trip.vehicle.id &&
                        o.shift < trip.shift,
                ),
            maund:
                trip.load.limit === null
                    ? ''
                    : String(
                          Number((trip.load.limit / KG_PER_MAUND).toFixed(2)),
                      ),
        })),
    );
    const [way, setWay] = useState<Way>('whole');
    // Orders that are cut in another way than the rest.
    const [exceptions, setExceptions] = useState<
        Record<number, { way: Way; customer: string }>
    >({});
    const [answer, setAnswer] = useState<{
        url: string;
        plan: Plan | null;
        error: string | null;
    } | null>(null);

    const chosen = rows.filter((row) => row.on);
    const ready =
        chosen.length > 0 && chosen.every((row) => Number(row.maund) > 0);
    const query = {
        date,
        way,
        trips: Object.fromEntries(
            chosen.map((row, i) => [
                i,
                { id: row.trip.id, maund: Number(row.maund) },
            ]),
        ),
        ways: Object.fromEntries(
            Object.entries(exceptions).map(([id, choice], i) => [
                i,
                { order_id: Number(id), way: choice.way },
            ]),
        ),
    };
    const url = ready ? AssignmentController.plan.url({ query }) : null;

    useEffect(() => {
        if (url === null) {
            return;
        }

        const stop = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const response = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    signal: stop.signal,
                });
                const body = await response.json();
                setAnswer({
                    url,
                    plan: response.ok ? (body as Plan) : null,
                    error: response.ok
                        ? null
                        : (body.message ?? t('Something went wrong.')),
                });
            } catch {
                if (!stop.signal.aborted) {
                    setAnswer({
                        url,
                        plan: null,
                        error: t('No connection. Try again.'),
                    });
                }
            }
        }, 250);

        return () => {
            clearTimeout(timer);
            stop.abort();
        };
    }, [url]);

    const current = url !== null && answer?.url === url;
    const plan = url === null ? null : (answer?.plan ?? null);
    const given =
        plan?.trips.reduce((sum, trip) => sum + trip.stops.length, 0) ?? 0;

    const change = (id: number, values: Partial<Row>) =>
        setRows((all) =>
            all.map((row) =>
                row.trip.id === id ? { ...row, ...values } : row,
            ),
        );
    const moveUp = (index: number) =>
        setRows((all) => {
            const next = [...all];
            [next[index - 1], next[index]] = [next[index], next[index - 1]];

            return next;
        });

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={t('Share the orders')}
            description={t(
                'Tick the vehicles, check the list, then press the button.',
            )}
            action={AssignmentController.applyPlan.form()}
            submitLabel={t('Give these orders')}
            canSubmit={current && plan !== null && given > 0}
            wide
        >
            {(errors) => (
                <>
                    <input type="hidden" name="date" value={date} />
                    <input type="hidden" name="way" value={way} />
                    {chosen.map((row, i) => (
                        <span key={row.trip.id} hidden>
                            <input
                                type="hidden"
                                name={`trips[${i}][id]`}
                                value={row.trip.id}
                            />
                            <input
                                type="hidden"
                                name={`trips[${i}][maund]`}
                                value={row.maund}
                            />
                        </span>
                    ))}
                    {Object.entries(exceptions).map(([id, choice], i) => (
                        <span key={id} hidden>
                            <input
                                type="hidden"
                                name={`ways[${i}][order_id]`}
                                value={id}
                            />
                            <input
                                type="hidden"
                                name={`ways[${i}][way]`}
                                value={choice.way}
                            />
                        </span>
                    ))}
                    {plan?.order_ids.map((id, i) => (
                        <input
                            key={id}
                            type="hidden"
                            name={`order_ids[${i}]`}
                            value={id}
                        />
                    ))}

                    <Field
                        label={t(
                            '1. Which vehicles go, and how much can each bring?',
                        )}
                        error={errors.trips}
                    >
                        <ul className="divide-y rounded-xl border">
                            {rows.map((row, i) => (
                                <li
                                    key={row.trip.id}
                                    className="flex flex-wrap items-center gap-3 px-3 py-2"
                                >
                                    <label className="flex min-h-11 min-w-0 flex-1 basis-48 cursor-pointer items-center gap-3 font-semibold">
                                        <Checkbox
                                            checked={row.on}
                                            onCheckedChange={(on) =>
                                                change(row.trip.id, {
                                                    on: on === true,
                                                })
                                            }
                                            className="size-5"
                                        />
                                        <span className="truncate">
                                            {tripLabel(row.trip)}
                                        </span>
                                    </label>
                                    <Input
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        step="any"
                                        value={row.maund}
                                        disabled={!row.on}
                                        onChange={(e) =>
                                            change(row.trip.id, {
                                                maund: e.target.value,
                                            })
                                        }
                                        aria-label={t('Maund for :name', {
                                            name: row.trip.label,
                                        })}
                                        className="h-11 w-24 text-end text-lg font-bold tabular-nums"
                                    />
                                    <span className="text-sm font-semibold text-muted-foreground">
                                        {t('maund')}
                                    </span>
                                    {i > 0 && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => moveUp(i)}
                                            aria-label={t(
                                                'Fill :name earlier',
                                                {
                                                    name: row.trip.label,
                                                },
                                            )}
                                            title={t('Fill this one earlier')}
                                        >
                                            <ArrowUp />
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </Field>

                    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2">
                        <Checkbox
                            checked={way === 'split'}
                            onCheckedChange={(on) => {
                                setWay(on === true ? 'split' : 'whole');
                                setExceptions({});
                            }}
                            className="size-5"
                        />
                        <span className="grid">
                            <span className="font-semibold">
                                {t('Split an order if it does not fit')}
                            </span>
                            <span className="text-sm text-muted-foreground">
                                {way === 'split'
                                    ? t(
                                          'One vehicle brings what fits, the next one brings the rest.',
                                      )
                                    : t(
                                          'Off: every order goes whole with one vehicle.',
                                      )}
                            </span>
                        </span>
                    </label>

                    <h3 className="text-sm font-semibold">
                        {t('2. Who brings what')}
                    </h3>

                    {!ready ? (
                        <p className="rounded-xl bg-muted p-3 text-sm font-semibold">
                            {t(
                                'Tick at least one trip and type how much it can bring.',
                            )}
                        </p>
                    ) : current && answer?.error ? (
                        <p className="rounded-xl bg-status-critical/10 p-3 text-sm font-semibold text-status-critical-text">
                            {answer.error}
                        </p>
                    ) : plan === null ? (
                        <p className="flex items-center gap-2 p-3 text-sm">
                            <Spinner />
                            {t('Working it out…')}
                        </p>
                    ) : (
                        <PlanPreview
                            plan={plan}
                            busy={!current}
                            exceptions={exceptions}
                            way={way}
                            onWay={(id, customer, choice) =>
                                setExceptions((all) => ({
                                    ...all,
                                    [id]: { way: choice, customer },
                                }))
                            }
                        />
                    )}
                </>
            )}
        </FormDialog>
    );
}

function PlanPreview({
    plan,
    busy,
    exceptions,
    way,
    onWay,
}: {
    plan: Plan;
    busy: boolean;
    exceptions: Record<number, { way: Way; customer: string }>;
    way: Way;
    onWay: (orderId: number, customer: string, way: Way) => void;
}) {
    // Also those that are kept whole now, so the choice can be changed back.
    const choices = new Map<number, string>([
        ...plan.cuts.map((cut) => [cut.order_id, cut.customer] as const),
        ...Object.entries(exceptions).map(
            ([id, choice]) => [Number(id), choice.customer] as const,
        ),
    ]);

    return (
        <div className={cn('grid gap-3', busy && 'opacity-60')}>
            {plan.trips.map((trip) => {
                const shared = plan.cuts.filter(
                    (cut) => cut.how === 'pickup' && cut.to === trip.label,
                );

                return (
                    <section key={trip.trip_id} className="rounded-xl border">
                        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
                            <h3 className="font-bold">{trip.label}</h3>
                            <span className="text-sm font-bold tabular-nums">
                                {t(':total of :limit', {
                                    total: formatQty('broiler', trip.total),
                                    limit: formatQty('broiler', trip.limit),
                                })}
                            </span>
                        </header>
                        <ol className="divide-y text-sm">
                            {trip.before > 0 && (
                                <li className="px-3 py-2 text-muted-foreground">
                                    {t('Already on this trip: :quantity', {
                                        quantity: formatQty(
                                            'broiler',
                                            trip.before,
                                        ),
                                    })}
                                </li>
                            )}
                            {trip.stops.map((stop) => (
                                <li
                                    key={stop.order_id}
                                    className="flex items-center justify-between gap-3 px-3 py-2"
                                >
                                    <span className="min-w-0 truncate font-semibold">
                                        {stop.customer}{' '}
                                        <span className="text-xs font-medium text-muted-foreground">
                                            {stop.number}
                                        </span>
                                    </span>
                                    <span className="flex items-center gap-1.5 font-semibold whitespace-nowrap tabular-nums">
                                        {stop.part && (
                                            <Split
                                                className="size-4 text-brand-blue dark:text-blue-300"
                                                aria-label={t('Part of it')}
                                            />
                                        )}
                                        {itemsText(stop.items)}
                                    </span>
                                </li>
                            ))}
                            {shared.map((cut) => (
                                <li
                                    key={`for-${cut.order_id}`}
                                    className="flex items-center justify-between gap-3 px-3 py-2 text-brand-blue dark:text-blue-300"
                                >
                                    <span className="min-w-0 font-semibold">
                                        {t('Gives on the road to :name', {
                                            name: cut.from,
                                        })}
                                    </span>
                                    <span className="font-semibold whitespace-nowrap tabular-nums">
                                        {itemsText(cut.items)}
                                    </span>
                                </li>
                            ))}
                            {trip.stops.length + shared.length === 0 &&
                                trip.before === 0 && (
                                    <li className="px-3 py-2 text-muted-foreground">
                                        {t('Nothing for this trip.')}
                                    </li>
                                )}
                        </ol>
                    </section>
                );
            })}

            {[...choices].map(([id, customer]) => {
                const cuts = plan.cuts.filter((cut) => cut.order_id === id);

                return (
                    <section
                        key={id}
                        className="grid gap-2 rounded-xl border border-brand-blue/40 bg-brand-blue/5 p-3"
                    >
                        {cuts.length === 0 && (
                            <p className="text-sm font-semibold">
                                {t(
                                    ':name gets the whole order from one vehicle.',
                                    {
                                        name: customer,
                                    },
                                )}
                            </p>
                        )}
                        {cuts.map((cut) => (
                            <p
                                key={cut.to}
                                className="flex items-start gap-2 text-sm font-semibold"
                            >
                                {cut.how === 'split' ? (
                                    <Split className="mt-0.5 size-4 shrink-0" />
                                ) : (
                                    <ArrowDownToLine className="mt-0.5 size-4 shrink-0" />
                                )}
                                {cut.how === 'split'
                                    ? t(
                                          ':name: :quantity goes with :to, the rest with :from.',
                                          {
                                              name: customer,
                                              quantity: itemsText(cut.items),
                                              to: cut.to,
                                              from: cut.from,
                                          },
                                      )
                                    : t(
                                          ':name: :from brings all of it and takes :quantity from :to.',
                                          {
                                              name: customer,
                                              quantity: itemsText(cut.items),
                                              to: cut.to,
                                              from: cut.from,
                                          },
                                      )}
                            </p>
                        ))}
                        <Segmented
                            label={t('This order')}
                            value={exceptions[id]?.way ?? way}
                            onChange={(choice) => onWay(id, customer, choice)}
                            options={ways()}
                            className="w-max max-w-full overflow-x-auto"
                        />
                    </section>
                );
            })}

            {plan.left.length > 0 ? (
                <section className="grid gap-1 rounded-xl bg-status-warning/15 p-3 text-sm">
                    <p className="flex items-center gap-2 font-bold">
                        <AlertTriangle
                            className="size-4 shrink-0 text-status-warning-text"
                            aria-hidden="true"
                        />
                        {t('Does not fit in any vehicle. It stays with you:')}
                    </p>
                    {plan.left.map((order) => (
                        <p key={order.order_id}>
                            {order.customer} {order.number} ·{' '}
                            {itemsText(order.items)}
                        </p>
                    ))}
                </section>
            ) : (
                plan.order_ids.length > 0 && (
                    <p className="flex items-center gap-2 text-sm font-semibold text-status-good-text">
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        {t('Every order has a vehicle.')}
                    </p>
                )
            )}
        </div>
    );
}
