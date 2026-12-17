import { router } from '@inertiajs/react';
import { Check, RotateCcw, Send } from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import { Pill } from '@/components/app';
import type { TripWithTasks } from '@/components/fleet/trip-card';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { t } from '@/lib/i18n';
import { sameOrder } from '@/lib/route-road';
import {
    isOpenOrder,
    tripStops,
    truckPlace,
    usualOrder,
} from '@/lib/trip-route';
import { RouteEditor } from './route-editor';

/**
 * The route of one trip. Opens by itself after orders are given to a driver,
 * already in the usual order; anything changed here is for this trip only.
 */
export function TripRouteDialog({
    trip,
    onClose,
}: {
    /** null = closed */
    trip: TripWithTasks | null;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={trip !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="max-h-[94svh] grid-cols-1 overflow-y-auto p-4 sm:max-w-5xl sm:p-6">
                {trip && (
                    <TripRoute
                        // Start again when the deliveries on the trip change.
                        key={trip.orders
                            .map((o) => `${o.id}${o.status}`)
                            .join()}
                        trip={trip}
                        onClose={onClose}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

function TripRoute({
    trip,
    onClose,
}: {
    trip: TripWithTasks;
    onClose: () => void;
}) {
    const saved = tripStops(trip.orders);
    const [stops, setStops] = useState(saved);
    const [busy, setBusy] = useState<'save' | 'send' | null>(null);

    const usual = usualOrder(stops, trip.orders);
    const isUsual = sameOrder(stops, usual);
    const changed = !sameOrder(stops, saved);
    const toSend = trip.orders.filter(
        (o) =>
            isOpenOrder(o) && o.status !== 'needs_confirmation' && !o.sent_at,
    ).length;

    const send = () =>
        router.post(
            AssignmentController.send.url(trip.id),
            {},
            {
                preserveScroll: true,
                onStart: () => setBusy('send'),
                onFinish: () => setBusy(null),
                onSuccess: onClose,
            },
        );

    const save = (then: 'save' | 'send') => {
        const next = then === 'send' ? send : onClose;

        if (!changed) {
            next();

            return;
        }

        router.put(
            AssignmentController.route.url(trip.id),
            { order_ids: stops.filter((s) => !s.fixed).map((s) => s.id) },
            {
                preserveScroll: true,
                onStart: () => setBusy(then),
                onFinish: () => setBusy(null),
                // Refused (new deliveries came in): stay open and show the route again.
                onSuccess: (page) =>
                    (page.flash as { toast?: { type: string } }).toast?.type !==
                        'error' && next(),
            },
        );
    };

    return (
        <>
            <DialogHeader className="pe-8 text-start">
                <DialogTitle className="flex flex-wrap items-center gap-2 text-xl">
                    {t('Route for :name', { name: trip.driver.name })}
                    {isUsual ? (
                        <Pill tone="good" icon={Check}>
                            {t('Usual route')}
                        </Pill>
                    ) : (
                        <Pill tone="warning">
                            {t('Different from the usual route')}
                        </Pill>
                    )}
                </DialogTitle>
                <DialogDescription>
                    {t(
                        'The driver has to deliver in this order. What you change here is for this trip only.',
                    )}
                </DialogDescription>
            </DialogHeader>

            <RouteEditor
                stops={stops}
                onChange={setStops}
                autoPlay
                truckAt={
                    stops.some((s) => s.fixed)
                        ? truckPlace(trip.orders)
                        : undefined
                }
                label={t('Route with :count stops', { count: stops.length })}
                tools={
                    !isUsual && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setStops(usual)}
                            className="h-10 rounded-xl px-4 font-semibold"
                        >
                            <RotateCcw />
                            {t('Use the usual route')}
                        </Button>
                    )
                }
            />

            <div className="sticky -bottom-4 z-30 -mx-4 -mb-4 flex flex-wrap justify-end gap-2 border-t bg-background/95 px-4 pt-3 pb-4 backdrop-blur sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
                <Button
                    type="button"
                    variant={toSend > 0 ? 'outline' : 'default'}
                    disabled={busy !== null}
                    onClick={() => save('save')}
                    className="h-12 flex-1 rounded-xl px-6 text-base font-bold sm:flex-none"
                >
                    {busy === 'save' ? <Spinner /> : <Check />}
                    {changed ? t('Save this route') : t('The route is fine')}
                </Button>
                {toSend > 0 && (
                    <Button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => save('send')}
                        className="h-12 flex-1 rounded-xl px-6 text-base font-bold sm:flex-none"
                    >
                        {busy === 'send' ? <Spinner /> : <Send />}
                        {changed
                            ? t('Save and send to driver app')
                            : t('Send to driver app')}
                    </Button>
                )}
            </div>
        </>
    );
}
