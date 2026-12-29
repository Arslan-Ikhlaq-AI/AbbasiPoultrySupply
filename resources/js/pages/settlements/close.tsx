import { Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowRight,
    Banknote,
    CheckCircle2,
    Flag,
    HandCoins,
    PartyPopper,
    Truck,
    Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import SettlementController from '@/actions/App/Http/Controllers/SettlementController';
import {
    DateNav,
    Field,
    FormDialog,
    Page,
    Pill,
    PostButton,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { MoneyAccounts } from '@/components/money/money-accounts';
import type { Accounts } from '@/components/money/types';
import { CashSummary } from '@/components/reports/cash-summary';
import type { DayCash } from '@/components/reports/cash-summary';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatRupees, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as collectionsIndex } from '@/routes/collections';
import {
    accounts as accountSettlement,
    close as closeDay,
    drivers as driverSettlement,
} from '@/routes/settlements';
import type { DateNavProps } from '@/types/app';

type Props = DateNavProps & {
    trips: {
        total: number;
        ended: number;
        stock_out: number;
        /** Not ended, with nothing left to collect or deliver. */
        ready: number;
    };
    /** What customers still owe for this day's deliveries. */
    owed: number;
    /** The day's deliveries in money, and whether the step was marked done by hand. */
    collection: Collection;
    driverSettled: boolean;
    accountSettled: boolean;
    balance: DayCash;
    accounts: Accounts;
};

type Collection = {
    /** Everything delivered this day, in money. */
    to_receive: number;
    /** What came in for it so far (driver, office, advance). */
    received: number;
    /** Still not paid. */
    owed: number;
    /** A person marked the step done, although some customers paid only part. */
    marked_done: boolean;
    marked_by: string | null;
    marked_at: string | null;
    note: string | null;
    /** What was still owed when it was marked done. */
    owed_when_marked: number | null;
};

type Step = {
    icon: LucideIcon;
    title: string;
    detail: string;
    done: boolean;
    action: string;
    href: string;
    /** Something that finishes the step right here, with one press. */
    quick?: ReactNode;
    /** More about the step, under its title. */
    extra?: ReactNode;
};

/**
 * "Close the day": the four things that finish a day, in the order they are
 * done. Each shows where it stands and has one button to the place it is done.
 */
export default function CloseDay({
    trips,
    owed,
    collection,
    driverSettled,
    accountSettled,
    balance,
    accounts,
    ...nav
}: Props) {
    const { auth } = usePage().props;
    const query = { query: { date: nav.date } };
    const tripsDone = trips.ended === trips.total && trips.stock_out === 0;
    const [markingDone, setMarkingDone] = useState(false);
    const collected = owed <= 0 || collection.marked_done;

    const steps: Step[] = [
        {
            icon: Truck,
            title: t('End the trips'),
            detail:
                trips.total === 0
                    ? t('No trips on this day.')
                    : tripsDone
                      ? t(
                            'All :count trips are ended and the vehicles are empty.',
                            {
                                count: trips.total,
                            },
                        )
                      : t(
                            ':ended of :count trips ended. Ending a trip puts what is left back in the warehouse.',
                            {
                                ended: trips.ended,
                                count: trips.total,
                            },
                        ),
            done: tripsDone,
            action: t('Open trips'),
            href: assignmentsIndex.url(query),
            quick: auth.can.operations && trips.ready > 0 && (
                <PostButton
                    action={AssignmentController.endFinished.form()}
                    data={{ trip_date: nav.date }}
                    className="h-12 w-full rounded-xl px-5 text-base font-bold sm:w-auto"
                >
                    <Flag />
                    {trips.ready === 1
                        ? t('End 1 finished trip')
                        : t('End :count finished trips', {
                              count: trips.ready,
                          })}
                </PostButton>
            ),
        },
        {
            icon: HandCoins,
            title: t('Take the cash from the drivers'),
            detail: driverSettled
                ? t('The drivers are settled for this day.')
                : t(
                      'Check what each driver delivered and collected, and take their cash.',
                  ),
            done: driverSettled,
            action: t('Driver settlement'),
            href: driverSettlement.url(query),
        },
        {
            icon: Wallet,
            title: t('Collect from customers'),
            detail:
                owed <= 0
                    ? t('Everything delivered this day is paid.')
                    : collection.marked_done
                      ? t(
                            'Marked done. :amount is still receivable and shows under "Receivables".',
                            { amount: formatRupees(owed) },
                        )
                      : t(
                            'Some customers paid only part. When you have checked it, mark this step done: what is unpaid stays under "Receivables".',
                        ),
            done: collected,
            action: t('Collect'),
            href: collectionsIndex.url(query),
            extra: collection.to_receive > 0 && (
                <CollectionAmounts collection={collection} />
            ),
            quick:
                owed <= 0 ? null : collection.marked_done ? (
                    <PostButton
                        action={SettlementController.collectionReopen.form()}
                        data={{ date: nav.date }}
                        variant="outline"
                        className="h-12 w-full rounded-xl px-5 text-base font-bold sm:w-auto"
                    >
                        {t('Open again')}
                    </PostButton>
                ) : (
                    <Button
                        onClick={() => setMarkingDone(true)}
                        className="h-12 w-full rounded-xl px-5 text-base font-bold sm:w-auto"
                    >
                        <CheckCircle2 />
                        {t('Mark as done')}
                    </Button>
                ),
        },
        {
            icon: Banknote,
            title: t('Count the cash and close'),
            detail: accountSettled
                ? t('The accounts are settled for this day.')
                : t(
                      'Count the cash in hand and close the accounts of the day.',
                  ),
            done: accountSettled,
            action: t('Account settlement'),
            href: accountSettlement.url(query),
        },
    ];

    const next = steps.findIndex((step) => !step.done);
    // Money still owed does not keep a day open.
    const closed = tripsDone && driverSettled && accountSettled;

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Close the day')}
            description={t(
                'Four things finish a day. Do them from top to bottom.',
            )}
        >
            <DateNav
                {...nav}
                href={(date) => closeDay.url({ query: { date } })}
                allowFuture={false}
            />

            {closed && (
                <p className="flex items-center gap-3 rounded-2xl border-2 border-status-good/50 bg-status-good/10 p-4 text-lg font-bold text-status-good-text">
                    <PartyPopper
                        className="size-7 shrink-0"
                        aria-hidden="true"
                    />
                    {t('This day is closed.')}
                </p>
            )}

            <Panel className="overflow-hidden">
                <ol className="divide-y">
                    {steps.map((step, i) => (
                        <li
                            key={step.title}
                            className={cn(
                                'flex flex-wrap items-center gap-4 px-4 py-4 sm:px-6',
                                i === next && 'bg-primary/[0.04]',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex size-12 shrink-0 items-center justify-center rounded-2xl',
                                    step.done
                                        ? 'bg-status-good/15 text-status-good-text'
                                        : 'bg-muted text-muted-foreground',
                                )}
                            >
                                {step.done ? (
                                    <CheckCircle2 className="size-6" />
                                ) : (
                                    <step.icon className="size-6" />
                                )}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                                    {i + 1}. {step.title}
                                    <Pill tone={step.done ? 'good' : 'warning'}>
                                        {step.done ? t('Done') : t('To do')}
                                    </Pill>
                                </p>
                                <p className="text-sm text-muted-foreground">
                                    {step.detail}
                                </p>
                                {step.extra}
                            </div>
                            {step.quick}
                            <Button
                                asChild
                                variant={
                                    i === next && !step.quick
                                        ? 'default'
                                        : 'outline'
                                }
                                className="h-12 w-full rounded-xl px-5 text-base font-bold sm:w-auto"
                            >
                                <Link href={step.href}>
                                    {step.action}
                                    <ArrowRight className="rtl:rotate-180" />
                                </Link>
                            </Button>
                        </li>
                    ))}
                </ol>
            </Panel>

            {/* The cash taken to the bank at the end of the day is written here. */}
            <MoneyAccounts
                accounts={accounts}
                total={balance.total}
                date={nav.date}
                today={nav.today}
                canMove
            />

            <CashSummary balance={balance} today={nav.today} />

            <FormDialog
                open={markingDone}
                onOpenChange={setMarkingDone}
                title={t('Mark collection as done?')}
                description={t(
                    'Nothing is written off: what is unpaid stays receivable from those customers and shows under "Receivables".',
                )}
                action={SettlementController.collectionDone.form()}
                submitLabel={t('Mark as done')}
            >
                {(errors) => (
                    <>
                        <input type="hidden" name="date" value={nav.date} />
                        <CollectionAmounts collection={collection} />
                        <Field
                            label={t('Note')}
                            htmlFor="collection-note"
                            optional
                            error={errors.note ?? errors.date}
                        >
                            <Textarea
                                id="collection-note"
                                name="note"
                                rows={2}
                                placeholder={t(
                                    'e.g. Ali will pay the rest on Monday',
                                )}
                            />
                        </Field>
                    </>
                )}
            </FormDialog>
        </Page>
    );
}

/** To receive, received and still owed for the day, side by side. */
function CollectionAmounts({ collection }: { collection: Collection }) {
    const boxes = [
        { label: t('To receive'), value: collection.to_receive, tone: '' },
        {
            label: t('Received'),
            value: collection.received,
            tone: 'text-status-good-text',
        },
        {
            label: t('Still receivable'),
            value: collection.owed,
            tone: collection.owed > 0 ? 'text-status-warning-text' : '',
        },
    ];

    return (
        <div className="mt-3 grid gap-2">
            <dl className="grid grid-cols-3 gap-2">
                {boxes.map((box) => (
                    <div
                        key={box.label}
                        className="rounded-xl bg-muted/60 px-3 py-2"
                    >
                        <dt className="text-xs font-medium text-muted-foreground">
                            {box.label}
                        </dt>
                        <dd
                            className={cn(
                                'text-base font-bold tabular-nums',
                                box.tone,
                            )}
                        >
                            {formatRupees(box.value)}
                        </dd>
                    </div>
                ))}
            </dl>
            {collection.marked_done && collection.marked_at && (
                <p className="text-xs text-muted-foreground">
                    {t('Marked done by :name at :time', {
                        name: collection.marked_by ?? '-',
                        time: formatTime(collection.marked_at),
                    })}
                    {collection.note && ` · ${collection.note}`}
                </p>
            )}
        </div>
    );
}
