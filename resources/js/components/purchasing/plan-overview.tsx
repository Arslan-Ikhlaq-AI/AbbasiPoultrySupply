import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    ClipboardList,
    Info,
    PencilLine,
    Plus,
    Send,
    UserRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import PurchasePlanController from '@/actions/App/Http/Controllers/PurchasePlanController';
import { Pill, PostButton } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { Button } from '@/components/ui/button';
import { formatDayMedium, formatRupees, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import type { Pickup, PurchasePlan, Trip } from '@/types/app';

/**
 * 0 nothing yet · 1 building · 2 confirmed, something to send · 3 everything
 * sent. A vendor added after sending puts a confirmed plan back on 2.
 */
export type PlanStage = 0 | 1 | 2 | 3;

export function planStage(
    plan: PurchasePlan,
    activeCount: number,
    toSendCount: number,
): PlanStage {
    if (plan.status === 'confirmed') {
        return toSendCount > 0 || !plan.sent_at ? 2 : 3;
    }

    return activeCount > 0 ? 1 : 0;
}

/** Still to collect and not on a driver's phone yet. */
export function notSent(items: Pickup[]): Pickup[] {
    return items.filter((i) => i.status === 'pending' && i.sent_at === null);
}

/**
 * The day's plan at a glance: where it is (build, confirm, send), the key
 * figures, and the one button that moves it on.
 */
export function PlanOverview({
    plan,
    items,
    trips,
    estimatedCost,
    onAdd,
    onAssign,
    className,
}: {
    plan: PurchasePlan;
    /** Every pickup of the plan, cancelled ones included. */
    items: Pickup[];
    trips: Trip[];
    estimatedCost: number;
    onAdd: () => void;
    /** Open "Assign driver" for the pickups that have none. */
    onAssign: () => void;
    className?: string;
}) {
    const active = items.filter((i) => i.status !== 'cancelled');
    const pending = active.filter((i) => i.status === 'pending');
    const collected = active.filter((i) => i.status === 'collected');
    const toSend = notSent(items);
    const noRate = pending.filter((i) => i.rate === null).length;
    const noDriver = pending.filter((i) => i.trip === null).length;
    const vendorCount = new Set(active.map((i) => i.vendor.id)).size;
    const stage = planStage(plan, active.length, toSend.length);
    /** Sent once already, and more has been added since. */
    const again = plan.sent_at !== null && toSend.length > 0;
    const sentCount = active.filter(
        (i) => i.sent_at !== null || i.status === 'collected',
    ).length;

    const steps = [
        {
            title: t('Build the plan'),
            hint:
                active.length === 0
                    ? t('Add vendors')
                    : vendorCount === 1
                      ? t('1 vendor')
                      : t(':count vendors', { count: vendorCount }),
        },
        {
            title: t('Confirm'),
            hint:
                plan.confirmed_at && stage >= 2
                    ? t('At :time', { time: formatTime(plan.confirmed_at) })
                    : t('Check rates and quantities'),
        },
        {
            title: t('Assign & send'),
            hint: plan.sent_at
                ? t('Last sent at :time', {
                      time: formatTime(plan.sent_at),
                  })
                : t('Drivers get it in the app'),
        },
    ];

    const figures = [
        {
            label: t('Expected cost'),
            value: formatRupees(estimatedCost),
        },
        {
            label: t('Pickups'),
            value: String(active.length),
            sub:
                pending.length > 0
                    ? t(':count to collect', { count: pending.length })
                    : undefined,
        },
        {
            label: t('Collected'),
            value: `${collected.length}/${active.length}`,
            progress: active.length ? collected.length / active.length : 0,
        },
        plan.sent_at
            ? {
                  label: t("On drivers' phones"),
                  value: `${sentCount}/${active.length}`,
                  progress: active.length ? sentCount / active.length : 0,
                  warn: toSend.length > 0,
              }
            : {
                  label: t('Drivers set'),
                  value: `${pending.length - noDriver}/${pending.length}`,
                  progress: pending.length
                      ? (pending.length - noDriver) / pending.length
                      : 0,
                  warn: noDriver > 0 && stage >= 2,
              },
    ];

    return (
        <Panel className={cn('overflow-hidden', className)}>
            {/* Title and status */}
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <ClipboardList className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="truncate text-lg leading-tight font-bold">
                            {t('Plan for :date', {
                                date: formatDayMedium(plan.date),
                            })}
                        </h2>
                        <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                            {t('Plan no. :number', {
                                number: String(plan.id).padStart(4, '0'),
                            })}
                        </p>
                    </div>
                </div>
                <StatusBadge
                    stage={stage}
                    notSentCount={again ? toSend.length : 0}
                />
            </div>

            {/* Steps and figures share whatever height the row gives */}
            <div className="flex flex-1 flex-col justify-center gap-5 py-5">
                {/* Steps */}
                <ol className="grid grid-cols-3 gap-2 px-5 sm:gap-4 sm:px-6">
                    {steps.map((step, i) => {
                        const number = i + 1;
                        // Building → step 1; confirmed → step 3 (send); all sent → done.
                        const at = stage <= 1 ? 1 : stage === 2 ? 3 : 4;
                        const done = number < at;
                        const current = number === at;

                        return (
                            <li
                                key={step.title}
                                aria-current={current ? 'step' : undefined}
                                className="min-w-0"
                            >
                                <span
                                    className={cn(
                                        'block h-1.5 rounded-full transition-colors',
                                        done
                                            ? 'bg-status-good'
                                            : current
                                              ? 'bg-primary'
                                              : 'bg-muted',
                                    )}
                                />
                                <div className="mt-3 flex items-start gap-2">
                                    <span
                                        className={cn(
                                            'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                                            done
                                                ? 'bg-status-good text-white'
                                                : current
                                                  ? 'bg-primary text-primary-foreground'
                                                  : 'bg-muted text-muted-foreground',
                                        )}
                                    >
                                        {done ? (
                                            <Check
                                                className="size-3.5"
                                                strokeWidth={3}
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            number
                                        )}
                                    </span>
                                    <span className="min-w-0">
                                        <span
                                            className={cn(
                                                'block text-sm leading-tight font-bold',
                                                !done &&
                                                    !current &&
                                                    'text-muted-foreground',
                                            )}
                                        >
                                            {step.title}
                                        </span>
                                        <span className="hidden truncate text-xs text-muted-foreground sm:block">
                                            {step.hint}
                                        </span>
                                    </span>
                                </div>
                            </li>
                        );
                    })}
                </ol>

                {/* Key figures */}
                <dl className="mx-5 grid grid-cols-2 overflow-hidden rounded-xl border sm:mx-6 md:grid-cols-4">
                    {figures.map((f, i) => (
                        <div
                            key={f.label}
                            className={cn(
                                'min-w-0 px-4 py-3',
                                i % 2 === 1 && 'border-s',
                                i >= 2 && 'border-t md:border-t-0',
                                i === 2 && 'md:border-s',
                            )}
                        >
                            <dt className="truncate text-xs font-semibold text-muted-foreground">
                                {f.label}
                            </dt>
                            <dd
                                className={cn(
                                    'mt-0.5 truncate text-lg leading-tight font-bold tabular-nums',
                                    f.warn && 'text-status-warning-text',
                                )}
                            >
                                {f.value}
                            </dd>
                            {f.progress !== undefined ? (
                                <span className="mt-2 block h-1 overflow-hidden rounded-full bg-muted">
                                    <span
                                        className={cn(
                                            'block h-full rounded-full',
                                            f.warn
                                                ? 'bg-status-warning'
                                                : 'bg-status-good',
                                        )}
                                        style={{
                                            width: `${f.progress * 100}%`,
                                        }}
                                    />
                                </span>
                            ) : (
                                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                    {f.sub ?? ' '}
                                </span>
                            )}
                        </div>
                    ))}
                </dl>
            </div>

            <NextAction
                plan={plan}
                stage={stage}
                toSendCount={toSend.length}
                again={again}
                noRate={noRate}
                noDriver={noDriver}
                hasTrips={trips.length > 0}
                onAdd={onAdd}
                onAssign={onAssign}
            />
        </Panel>
    );
}

function StatusBadge({
    stage,
    notSentCount,
}: {
    stage: PlanStage;
    /** New pickups waiting after the plan was already sent. */
    notSentCount: number;
}) {
    if (notSentCount > 0) {
        return (
            <Pill tone="warning" icon={Send}>
                {notSentCount === 1
                    ? t('1 not sent yet')
                    : t(':count not sent yet', { count: notSentCount })}
            </Pill>
        );
    }

    if (stage === 3) {
        return (
            <Pill tone="good" icon={Send}>
                {t('Sent to drivers')}
            </Pill>
        );
    }

    if (stage === 2) {
        return (
            <Pill tone="info" icon={CheckCircle2}>
                {t('Confirmed')}
            </Pill>
        );
    }

    return (
        <Pill tone="muted" icon={PencilLine}>
            {t('Draft')}
        </Pill>
    );
}

/** The footer: what to do now, and the button for it. */
function NextAction({
    plan,
    stage,
    toSendCount,
    again,
    noRate,
    noDriver,
    hasTrips,
    onAdd,
    onAssign,
}: {
    plan: PurchasePlan;
    stage: PlanStage;
    toSendCount: number;
    again: boolean;
    noRate: number;
    noDriver: number;
    hasTrips: boolean;
    onAdd: () => void;
    onAssign: () => void;
}) {
    const main = 'h-11 rounded-xl px-5 font-bold';
    const second = 'h-11 rounded-xl px-4 font-semibold';

    const changePlan = (
        <PostButton
            action={PurchasePlanController.reopen.form(plan.id)}
            variant="ghost"
            className={second}
        >
            <PencilLine />
            {t('Change plan')}
        </PostButton>
    );

    const assignButton = (primary: boolean) =>
        hasTrips ? (
            <Button
                variant={primary ? 'default' : 'outline'}
                onClick={onAssign}
                className={primary ? main : second}
            >
                <UserRound />
                {t('Assign driver')}
            </Button>
        ) : (
            <Button variant="outline" asChild className={second}>
                <Link
                    href={assignmentsIndex.url({ query: { date: plan.date } })}
                >
                    <UserRound />
                    {t("Choose the day's drivers")}
                </Link>
            </Button>
        );

    let warn = false;
    let message: string;
    let actions: ReactNode;

    if (stage === 0) {
        message = t('Start by adding the vendors you will buy from.');
        actions = (
            <Button onClick={onAdd} className={main}>
                <Plus />
                {t('Add vendor')}
            </Button>
        );
    } else if (stage === 1) {
        warn = noRate > 0;
        message = warn
            ? noRate === 1
                ? t(':no_rate pickup has no rate yet. Enter the rate first.', {
                      no_rate: noRate,
                  })
                : t(
                      ':no_rate pickups have no rate yet. Enter the rate first.',
                      { no_rate: noRate },
                  )
            : t('Check the quantities and rates, then confirm the plan.');
        actions = (
            <>
                {noDriver > 0 && hasTrips && assignButton(false)}
                <PostButton
                    action={PurchasePlanController.confirm.form(plan.id)}
                    disabled={warn}
                    className={main}
                >
                    <CheckCircle2 />
                    {t('Confirm plan')}
                </PostButton>
            </>
        );
    } else if (stage === 2) {
        warn = noDriver > 0 || noRate > 0;
        message =
            noDriver > 0
                ? noDriver === 1
                    ? t('Choose a driver for :no_driver pickup first.', {
                          no_driver: noDriver,
                      })
                    : t('Choose a driver for :no_driver pickups first.', {
                          no_driver: noDriver,
                      })
                : noRate > 0
                  ? noRate === 1
                      ? t(
                            ':no_rate pickup has no rate yet. Enter the rate first.',
                            { no_rate: noRate },
                        )
                      : t(
                            ':no_rate pickups have no rate yet. Enter the rate first.',
                            { no_rate: noRate },
                        )
                  : again
                    ? toSendCount === 1
                        ? t(
                              "1 new pickup is not on the driver's phone yet. Send it now.",
                          )
                        : t(
                              ":count new pickups are not on the drivers' phones yet. Send them now.",
                              { count: toSendCount },
                          )
                    : t(
                          'All pickups have a driver. Send the plan to their app.',
                      );
        actions = (
            <>
                {/* Once anything is on a phone, changes are made directly. */}
                {!plan.sent_at && changePlan}
                {noDriver > 0 && assignButton(true)}
                <PostButton
                    action={PurchasePlanController.send.form(plan.id)}
                    disabled={warn}
                    variant={warn ? 'outline' : 'default'}
                    className={warn ? second : main}
                >
                    <Send />
                    {again
                        ? toSendCount === 1
                            ? t('Send 1 new pickup')
                            : t('Send :count new pickups', {
                                  count: toSendCount,
                              })
                        : t('Send to drivers')}
                </PostButton>
            </>
        );
    } else {
        message = t(
            "Everything is on the drivers' phones. Need more? Add another vendor and send it.",
        );
        actions = (
            <Button variant="outline" onClick={onAdd} className={second}>
                <Plus />
                {t('Add vendor')}
            </Button>
        );
    }

    const Icon = warn ? AlertTriangle : stage === 3 ? CheckCircle2 : Info;

    return (
        <div
            className={cn(
                'flex flex-wrap items-center gap-x-4 gap-y-3 border-t px-5 py-4 sm:px-6',
                warn
                    ? 'bg-status-warning/[0.08]'
                    : stage === 3
                      ? 'bg-status-good/[0.06]'
                      : 'bg-muted/40',
            )}
        >
            <p
                className={cn(
                    'flex min-w-0 flex-1 basis-60 items-start gap-2 text-sm',
                    warn
                        ? 'font-semibold text-status-warning-text'
                        : stage === 3
                          ? 'font-semibold text-status-good-text'
                          : 'text-muted-foreground',
                )}
            >
                <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {message}
            </p>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                {actions}
            </div>
        </div>
    );
}
