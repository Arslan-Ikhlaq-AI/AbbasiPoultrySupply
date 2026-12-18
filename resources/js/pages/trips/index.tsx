import { Link, router } from '@inertiajs/react';
import {
    CheckCircle2,
    Flag,
    PackageCheck,
    RotateCcw,
    Trash2,
    Truck,
    X,
} from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import {
    EmptyState,
    FormDialog,
    Page,
    Pill,
    PostButton,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { EndTripDialog } from '@/components/fleet/end-trip-dialog';
import type { LeftOver } from '@/components/fleet/end-trip-dialog';
import { TripStatusPill } from '@/components/fleet/trip-status-pill';
import {
    DateBox,
    FilterChips,
    Pager,
    SearchBox,
} from '@/components/payments/list-tools';
import { formatDate } from '@/components/payments/format';
import { Button } from '@/components/ui/button';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatQty, POULTRY } from '@/lib/poultry';
import { shiftLabel } from '@/lib/trips';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as tripsIndex } from '@/routes/trips';
import type { Paginated, Trip } from '@/types/app';

type Status = 'all' | 'running' | 'ended';

/** Empty dates = every day. */
type Filters = { status: Status; q: string; from: string; to: string };

type Row = Trip & {
    orders_count: number;
    pickups_count: number;
    orders_open: number;
    pickups_open: number;
    sales: number;
    received: number;
    left: LeftOver[];
    next_driver: string | null;
};

type Props = {
    filters: Filters;
    today: string;
    counts: Record<Status, number>;
    trips: Paginated<Row>;
};

function tripsUrl(filters: Filters, change: Partial<Filters>): string {
    const next = { ...filters, ...change };

    return tripsIndex.url({
        query: {
            status: next.status === 'all' ? undefined : next.status,
            q: next.q || undefined,
            from: next.from || undefined,
            to: next.to || undefined,
        },
    });
}

/** Every trip of every day: who drove, how much is done, and whether it is ended. */
export default function Trips({ filters, today, counts, trips }: Props) {
    const [endingId, setEndingId] = useState<number | null>(null);
    // Looked up again after unloading, so the pop-up sees the empty vehicle.
    const ending = trips.data.find((trip) => trip.id === endingId) ?? null;
    const [deleting, setDeleting] = useState<Row | null>(null);
    const filtered =
        filters.q !== '' || filters.from !== '' || filters.to !== '';
    const go = (change: Partial<Filters>) =>
        router.get(
            tripsUrl(filters, change),
            {},
            { preserveState: true, preserveScroll: true },
        );

    return (
        <Page
            eyebrow={t('Deliver')}
            title={t('All trips')}
            description={t(
                'Every driver who went out, newest day first. A running trip is on the driver app; end it when everything is delivered and settled.',
            )}
        >
            <Panel>
                <div className="flex flex-col gap-4 p-4 sm:p-6">
                    <FilterChips<Status>
                        label={t('Which trips')}
                        value={filters.status}
                        href={(status) => tripsUrl(filters, { status })}
                        options={[
                            {
                                value: 'all',
                                label: t('All trips'),
                                count: counts.all,
                            },
                            {
                                value: 'running',
                                label: t('Running'),
                                count: counts.running,
                                tone: 'bg-brand-orange',
                            },
                            {
                                value: 'ended',
                                label: t('Ended'),
                                count: counts.ended,
                                tone: 'bg-status-good',
                            },
                        ]}
                    />
                    <div className="flex flex-wrap items-end gap-3">
                        <SearchBox
                            key={filters.q}
                            value={filters.q}
                            url={(q) => tripsUrl(filters, { q })}
                            placeholder={t('Search: driver or vehicle')}
                            className="flex-1 basis-72"
                        />
                        <DateBox
                            label={t('From')}
                            value={filters.from || null}
                            max={filters.to || undefined}
                            onChange={(from) => go({ from: from ?? '' })}
                        />
                        <DateBox
                            label={t('To')}
                            value={filters.to || null}
                            min={filters.from || undefined}
                            onChange={(to) => go({ to: to ?? '' })}
                        />
                        {(filters.from || filters.to) && (
                            <Button
                                variant="ghost"
                                onClick={() => go({ from: '', to: '' })}
                                className="h-11 rounded-xl"
                            >
                                <X />
                                {t('All dates')}
                            </Button>
                        )}
                    </div>
                </div>

                {trips.data.length === 0 ? (
                    <EmptyState
                        icon={Truck}
                        title={
                            filtered ? t('No trip matches') : t('No trips here')
                        }
                        description={
                            filtered
                                ? t('Try another search or other dates.')
                                : t(
                                      'Trips are made on the Trips & drivers page.',
                                  )
                        }
                        className="mx-4 mb-6 sm:mx-6"
                    />
                ) : (
                    <ul className="divide-y border-t">
                        {trips.data.map((trip) => (
                            <TripRow
                                key={trip.id}
                                trip={trip}
                                isToday={trip.date === today}
                                onEnd={() => setEndingId(trip.id)}
                                onDelete={() => setDeleting(trip)}
                            />
                        ))}
                    </ul>
                )}
                <Pager page={trips} noun={t('trips')} />
            </Panel>

            <EndTripDialog
                trip={
                    ending && {
                        label: `${ending.label} · ${formatDate(ending.date)}`,
                        openOrders: ending.orders_open,
                        openPickups: ending.pickups_open,
                        left: ending.left,
                        handTo: ending.next_driver,
                    }
                }
                endAction={
                    ending ? AssignmentController.end.form(ending.id) : null
                }
                onClose={() => setEndingId(null)}
                canTakeBack
            />

            {/* The server refuses when the driver already collected, delivered or loaded. */}
            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Delete this trip?')}
                description={
                    deleting
                        ? t(
                              ':label. Their pickups and deliveries go back to "Not given to anyone yet".',
                              {
                                  label: `${deleting.label} · ${formatDate(deleting.date)}`,
                              },
                          )
                        : ''
                }
                action={
                    deleting
                        ? AssignmentController.destroy.form(deleting.id)
                        : null
                }
                submitLabel={t('Delete trip')}
                destructive
            />
        </Page>
    );
}

function TripRow({
    trip,
    isToday,
    onEnd,
    onDelete,
}: {
    trip: Row;
    isToday: boolean;
    onEnd: () => void;
    onDelete: () => void;
}) {
    const collected = trip.pickups_count - trip.pickups_open;
    const finished = trip.orders_count - trip.orders_open;
    const shift = shiftLabel(trip);

    return (
        <li className="grid gap-x-5 gap-y-3 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto_17rem] lg:items-center">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
                    {formatDate(trip.date)}
                    {isToday && <Pill tone="info">{t('Today')}</Pill>}
                    <TripStatusPill trip={trip} />
                </p>
                <p className="mt-1 truncate text-base font-bold">
                    {trip.driver.name}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                    <bdi>{trip.vehicle.plate_number}</bdi> · {trip.vehicle.name}
                    {shift && ` · ${shift}`}
                </p>
            </div>

            <div className="flex flex-wrap gap-2">
                <Pill
                    tone={
                        trip.pickups_count > 0 && trip.pickups_open === 0
                            ? 'good'
                            : 'muted'
                    }
                    icon={PackageCheck}
                >
                    {t(':collected of :count collected', {
                        collected,
                        count: trip.pickups_count,
                    })}
                </Pill>
                <Pill
                    tone={
                        trip.orders_count > 0 && trip.orders_open === 0
                            ? 'good'
                            : 'muted'
                    }
                    icon={CheckCircle2}
                >
                    {t(':done of :count stops done', {
                        done: finished,
                        count: trip.orders_count,
                    })}
                </Pill>
                {trip.left.map((l) => (
                    <Pill
                        key={l.poultry_type}
                        tone={l.quantity < 0 ? 'critical' : 'warning'}
                        icon={Truck}
                    >
                        {/* Below zero: more was delivered than was loaded. */}
                        {t(
                            l.quantity < 0
                                ? 'Short: :quantity :type'
                                : 'Left: :quantity :type',
                            {
                                quantity: formatQty(
                                    l.poultry_type,
                                    Math.abs(l.quantity),
                                ),
                                type: POULTRY[l.poultry_type].label,
                            },
                        )}
                    </Pill>
                ))}
            </div>

            <dl className="flex gap-6 text-sm">
                <Figure label={t('Sales')} value={trip.sales} />
                <Figure label={t('Received')} value={trip.received} />
            </dl>

            <div className="flex flex-wrap gap-2 lg:justify-end">
                <Button
                    variant="outline"
                    asChild
                    className="h-11 rounded-xl px-4 font-semibold"
                >
                    <Link
                        href={assignmentsIndex.url({
                            query: { date: trip.date },
                        })}
                    >
                        {t('Open')}
                    </Link>
                </Button>
                {trip.ended_at ? (
                    <PostButton
                        action={AssignmentController.reopen.form(trip.id)}
                        variant="ghost"
                        className="h-11 rounded-xl px-4 font-semibold"
                    >
                        <RotateCcw />
                        {t('Reopen trip')}
                    </PostButton>
                ) : (
                    <Button
                        onClick={onEnd}
                        className="h-11 rounded-xl px-4 font-semibold"
                    >
                        <Flag />
                        {t('End trip')}
                    </Button>
                )}
                <Button
                    variant="outline"
                    size="icon"
                    onClick={onDelete}
                    className="size-11 rounded-xl text-destructive hover:text-destructive"
                    aria-label={t('Delete trip')}
                    title={t('Delete trip')}
                >
                    <Trash2 />
                </Button>
            </div>
        </li>
    );
}

function Figure({ label, value }: { label: string; value: number }) {
    return (
        <div className="min-w-20 lg:text-end">
            <dt className="text-xs font-semibold text-muted-foreground">
                {label}
            </dt>
            <dd className="font-bold tabular-nums">{formatRupees(value)}</dd>
        </div>
    );
}

Trips.layout = {
    breadcrumbs: [{ title: t('All trips'), href: tripsIndex() }],
};
