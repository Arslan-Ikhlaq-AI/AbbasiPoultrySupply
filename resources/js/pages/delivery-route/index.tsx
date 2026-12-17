import { Link, router } from '@inertiajs/react';
import {
    Check,
    CheckCircle2,
    MapPinPlus,
    Plus,
    Route,
    Search,
    Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import DeliveryRouteController from '@/actions/App/Http/Controllers/DeliveryRouteController';
import { EmptyState, Page } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { RouteEditor } from '@/components/route/route-editor';
import type { RoadStop } from '@/components/route/route-road';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { t } from '@/lib/i18n';
import { sameOrder } from '@/lib/route-road';
import { create as customerCreate } from '@/routes/customers';
import { index as deliveryRouteIndex } from '@/routes/delivery-route';
import type { RouteStop } from '@/types/app';

type Props = {
    /** Customers on the route, first stop first. */
    stops: RouteStop[];
    /** Active customers who are not on it yet. */
    waiting: RouteStop[];
};

const toRoad = (customer: RouteStop): RoadStop => ({
    id: customer.id,
    title: customer.name,
    subtitle: customer.area ?? customer.address,
});

/** Where every customer comes on the usual delivery route. */
export default function DeliveryRoute(props: Props) {
    // A fresh start whenever the saved route changes.
    return (
        <RoutePlanner key={props.stops.map((s) => s.id).join()} {...props} />
    );
}

function RoutePlanner({ stops, waiting }: Props) {
    const saved = stops.map(toRoad);
    const [route, setRoute] = useState(saved);
    const [saving, setSaving] = useState(false);
    const [query, setQuery] = useState('');

    const onRoute = new Set(route.map((s) => s.id));
    const removed = stops.filter((s) => !onRoute.has(s.id));
    // Customers taken off just now can be put straight back.
    const off = [...removed, ...waiting.filter((c) => !onRoute.has(c.id))];
    const q = query.trim().toLowerCase();
    const shown = off.filter(
        (c) =>
            q === '' ||
            c.name.toLowerCase().includes(q) ||
            (c.area ?? '').toLowerCase().includes(q) ||
            (c.address ?? '').toLowerCase().includes(q),
    );
    const changed = !sameOrder(route, saved);
    const leaving = useLeaveWarning(changed);

    const add = (customers: RouteStop[]) =>
        setRoute((now) => [...now, ...customers.map(toRoad)]);

    const save = () => {
        leaving.allow(true);
        router.put(
            DeliveryRouteController.update.url(),
            {
                customer_ids: route.map((s) => s.id),
                removed_ids: removed.map((s) => s.id),
            },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => {
                    setSaving(false);
                    leaving.allow(false);
                },
            },
        );
    };

    const nobody = stops.length === 0 && waiting.length === 0;

    return (
        <Page
            eyebrow={t('Deliver')}
            title={t('Delivery route')}
            description={t(
                'Put your customers in the order the vehicle visits them. Every new trip starts with this route, and you can still change one trip on its own.',
            )}
        >
            {nobody ? (
                <EmptyState
                    icon={Route}
                    title={t('No customers yet')}
                    description={t(
                        'Add your customers first. Then put them on the route here.',
                    )}
                    action={
                        <Button
                            asChild
                            className="h-12 rounded-xl px-5 text-base font-bold"
                        >
                            <Link href={customerCreate()}>
                                <Plus />
                                {t('Add customer')}
                            </Link>
                        </Button>
                    }
                    className="bg-card"
                />
            ) : (
                <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
                    {/* Customers without a place: first on a phone, at the side on a big screen */}
                    <Panel className="xl:sticky xl:top-20 xl:order-2">
                        <header className="flex items-start gap-3 px-5 pt-5">
                            <span
                                className={
                                    off.length > 0
                                        ? 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-status-warning/20 text-status-warning-text'
                                        : 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-status-good/12 text-status-good-text'
                                }
                            >
                                {off.length > 0 ? (
                                    <MapPinPlus className="size-5" />
                                ) : (
                                    <CheckCircle2 className="size-5" />
                                )}
                            </span>
                            <div className="min-w-0">
                                <h2 className="text-base font-bold">
                                    {off.length > 0
                                        ? t('Not on the route yet')
                                        : t('Everyone is on the route')}
                                </h2>
                                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                                    {off.length > 0
                                        ? t(
                                              'Press them in the order you visit them. Each one becomes the next stop.',
                                          )
                                        : t(
                                              'New customers get their place when you add them.',
                                          )}
                                </p>
                            </div>
                        </header>

                        {off.length > 0 && (
                            <div className="grid gap-3 p-5 pt-4">
                                {off.length > 8 && (
                                    <div className="relative">
                                        <Search
                                            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                                            aria-hidden="true"
                                        />
                                        <Input
                                            value={query}
                                            onChange={(e) =>
                                                setQuery(e.target.value)
                                            }
                                            placeholder={t(
                                                'Search name or area',
                                            )}
                                            aria-label={t(
                                                'Search name or area',
                                            )}
                                            className="h-11 rounded-xl ps-9"
                                        />
                                    </div>
                                )}
                                <ul className="grid max-h-[22rem] grid-cols-1 gap-2 overflow-y-auto pe-1 xl:max-h-[26rem]">
                                    {shown.map((customer) => (
                                        <li
                                            key={customer.id}
                                            className="min-w-0"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => add([customer])}
                                                className="group flex w-full items-center gap-3 rounded-xl border bg-card p-2.5 text-start transition-colors hover:border-brand-orange hover:bg-brand-orange/[0.05] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                                            >
                                                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-dashed text-sm font-extrabold text-muted-foreground tabular-nums transition-colors group-hover:border-solid group-hover:border-brand-orange group-hover:bg-brand-orange group-hover:text-white">
                                                    {route.length + 1}
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-sm font-bold">
                                                        {customer.name}
                                                    </span>
                                                    <span className="block truncate text-xs text-muted-foreground">
                                                        {customer.area ??
                                                            customer.address ??
                                                            t('No area')}
                                                    </span>
                                                </span>
                                                <Plus
                                                    className="size-5 shrink-0 text-muted-foreground group-hover:text-brand-orange"
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                                {shown.length > 1 && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => add(shown)}
                                        className="h-11 rounded-xl font-semibold"
                                    >
                                        <Plus />
                                        {t('Add all :count at the end', {
                                            count: shown.length,
                                        })}
                                    </Button>
                                )}
                            </div>
                        )}
                        {off.length === 0 && <div className="h-5" />}
                    </Panel>

                    <div className="grid min-w-0 grid-cols-1 gap-4 xl:order-1">
                        {route.length > 0 ? (
                            <RouteEditor
                                stops={route}
                                onChange={setRoute}
                                onRemove={(id) =>
                                    setRoute((now) =>
                                        now.filter((s) => s.id !== id),
                                    )
                                }
                                removeLabel={t('Take off the route')}
                                label={t('Route with :count stops', {
                                    count: route.length,
                                })}
                            />
                        ) : (
                            <EmptyState
                                icon={Route}
                                title={t('The road is still empty')}
                                description={t(
                                    'Press the customer you visit first, then the second, and so on.',
                                )}
                                className="bg-card py-16"
                            />
                        )}

                        {changed && (
                            <div className="page-enter sticky bottom-4 z-30 flex flex-wrap items-center gap-2 rounded-2xl border border-brand-orange/40 bg-card/95 p-3 shadow-card-hover backdrop-blur">
                                <p className="min-w-0 flex-1 basis-40 px-2 text-sm font-bold">
                                    {t('You changed the route')}
                                </p>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={saving}
                                    onClick={() => setRoute(saved)}
                                    className="h-11 rounded-xl px-4 font-semibold"
                                >
                                    <Undo2 />
                                    {t('Undo')}
                                </Button>
                                <Button
                                    type="button"
                                    disabled={saving}
                                    onClick={save}
                                    className="h-11 rounded-xl px-6 font-bold shadow-sm shadow-primary/25"
                                >
                                    {saving ? <Spinner /> : <Check />}
                                    {t('Save route')}
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </Page>
    );
}

/** Ask before a changed route that was not saved is thrown away. */
function useLeaveWarning(active: boolean) {
    const allowed = useRef(false);

    useEffect(() => {
        if (!active) {
            return;
        }

        const unload = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', unload);
        const off = router.on('before', (event) => {
            if (
                !allowed.current &&
                !event.detail.visit.prefetch &&
                !window.confirm(
                    t('The route is not saved. Leave without saving?'),
                )
            ) {
                event.preventDefault();
            }
        });

        return () => {
            window.removeEventListener('beforeunload', unload);
            off();
        };
    }, [active]);

    return {
        allow: (now: boolean) => {
            allowed.current = now;
        },
    };
}

DeliveryRoute.layout = {
    breadcrumbs: [{ title: t('Delivery route'), href: deliveryRouteIndex() }],
};
