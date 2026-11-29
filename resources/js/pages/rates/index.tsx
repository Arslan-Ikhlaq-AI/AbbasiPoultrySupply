import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowDown,
    ArrowUp,
    BadgeCheck,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    MessageCircle,
    Minus,
    Pencil,
    PhoneCall,
    Plus,
    Scale,
    Store,
    Trash2,
    TrendingDown,
    TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import DailyRateController from '@/actions/App/Http/Controllers/DailyRateController';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { StatCard } from '@/components/dashboard/stat-card';
import { PageHeader } from '@/components/page-header';
import { ConfirmDeleteDialog } from '@/components/purchasing/confirm-delete-dialog';
import { ContactButtons } from '@/components/purchasing/contact-buttons';
import type { RateFormValues } from '@/components/purchasing/rate-form-dialog';
import { RateFormDialog } from '@/components/purchasing/rate-form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    formatDayLong,
    formatDayShort,
    formatNumber,
    formatRate,
    formatTime,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { index as ratesIndex } from '@/routes/rates';
import { index as vendorsIndex } from '@/routes/vendors';
import type {
    DailyRate,
    RatesSummary,
    VendorOption,
    VendorSummary,
} from '@/types/purchasing';

type Props = {
    date: string;
    today: string;
    prevDate: string;
    nextDate: string;
    rates: DailyRate[];
    pending: VendorSummary[];
    vendors: VendorOption[];
    summary: RatesSummary;
};

function Change({ rate, previous }: { rate: number; previous: number | null }) {
    if (previous === null) {
        return <span className="text-xs text-muted-foreground">New</span>;
    }

    const diff = Math.round((rate - previous) * 100) / 100;

    if (diff === 0) {
        return (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <Minus className="size-3.5" aria-hidden="true" />
                Same
            </span>
        );
    }

    // We are buying: a lower rate than last time is good news.
    const cheaper = diff < 0;
    const Icon = cheaper ? ArrowDown : ArrowUp;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 text-xs font-bold tabular-nums',
                cheaper ? 'text-status-good-text' : 'text-status-critical-text',
            )}
            title={`Previous: ${formatRate(previous)}/kg`}
        >
            <Icon className="size-3.5" aria-hidden="true" />
            {formatRate(Math.abs(diff))}
        </span>
    );
}

function SourceBadge({ source }: { source: DailyRate['source'] }) {
    return source === 'whatsapp' ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#25d366]/12 px-2 py-0.5 text-[11px] font-semibold text-[#128c4b] dark:text-[#3ddc84]">
            <MessageCircle className="size-3" aria-hidden="true" />
            WhatsApp
        </span>
    ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
            <PhoneCall className="size-3" aria-hidden="true" />
            Manual
        </span>
    );
}

export default function Rates({
    date,
    today,
    prevDate,
    nextDate,
    rates,
    pending,
    vendors,
    summary,
}: Props) {
    const [dialog, setDialog] = useState<{
        open: boolean;
        initial: RateFormValues;
    }>({ open: false, initial: {} });
    const [deleting, setDeleting] = useState<DailyRate | null>(null);

    const isToday = date === today;
    const lowestVendors = rates
        .filter((r) => r.rate === summary.lowest)
        .map((r) => r.vendor.name);
    const highest = rates.find((r) => r.rate === summary.highest);

    const openNew = (initial: RateFormValues = {}) =>
        setDialog({ open: true, initial });

    const openEdit = (rate: DailyRate) =>
        setDialog({
            open: true,
            initial: {
                vendor_id: rate.vendor.id,
                vendor_name: rate.vendor.name,
                rate: rate.rate,
                quantity: rate.quantity,
                note: rate.note,
            },
        });

    return (
        <>
            <Head title="Daily rates" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
                <PageHeader
                    eyebrow="Purchasing"
                    title="Daily rates"
                    description="Live bird rates from your vendors in Rs per kg. The lowest rate is always at the top."
                    actions={
                        <Button
                            onClick={() => openNew()}
                            className="rounded-lg shadow-md shadow-primary/20"
                        >
                            <Plus />
                            Enter rate
                        </Button>
                    }
                />

                {/* Date navigation */}
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-2 pr-3">
                    <Button
                        variant="ghost"
                        size="icon"
                        asChild
                        className="rounded-lg"
                    >
                        <Link
                            href={ratesIndex({ query: { date: prevDate } })}
                            preserveScroll
                            aria-label="Previous day"
                        >
                            <ChevronLeft />
                        </Link>
                    </Button>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="hidden size-9 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange sm:flex">
                            <CalendarDays className="size-4.5" />
                        </span>
                        <div className="min-w-0">
                            <p className="truncate font-bold">
                                <span className="sm:hidden">
                                    {formatDayShort(date)}
                                </span>
                                <span className="hidden sm:inline">
                                    {formatDayLong(date)}
                                </span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {isToday ? "Today's rates" : 'Past rates'}
                            </p>
                        </div>
                    </div>
                    <Input
                        type="date"
                        value={date}
                        max={today}
                        onChange={(e) =>
                            e.target.value &&
                            router.get(
                                ratesIndex.url({
                                    query: { date: e.target.value },
                                }),
                                {},
                                { preserveScroll: true },
                            )
                        }
                        className="h-9 w-auto rounded-lg"
                        aria-label="Pick a date"
                    />
                    {!isToday && (
                        <Button
                            variant="outline"
                            size="sm"
                            asChild
                            className="rounded-lg"
                        >
                            <Link href={ratesIndex()}>Today</Link>
                        </Button>
                    )}
                    <Button
                        variant="ghost"
                        size="icon"
                        asChild={!isToday}
                        disabled={isToday}
                        className="rounded-lg"
                    >
                        {isToday ? (
                            <ChevronRight />
                        ) : (
                            <Link
                                href={ratesIndex({ query: { date: nextDate } })}
                                preserveScroll
                                aria-label="Next day"
                            >
                                <ChevronRight />
                            </Link>
                        )}
                    </Button>
                </div>

                {/* Summary */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        featured
                        label="Lowest rate"
                        value={
                            summary.lowest === null
                                ? '—'
                                : `${formatRate(summary.lowest)}/kg`
                        }
                        icon={TrendingDown}
                        footnote={
                            lowestVendors.length
                                ? lowestVendors.join(', ')
                                : 'No rates yet'
                        }
                    />
                    <StatCard
                        label="Average rate"
                        value={
                            summary.average === null
                                ? '—'
                                : `${formatRate(summary.average)}/kg`
                        }
                        icon={Scale}
                        footnote={`Across ${summary.reported} vendor${summary.reported === 1 ? '' : 's'}`}
                    />
                    <StatCard
                        label="Highest rate"
                        value={
                            summary.highest === null
                                ? '—'
                                : `${formatRate(summary.highest)}/kg`
                        }
                        icon={TrendingUp}
                        footnote={highest?.vendor.name ?? 'No rates yet'}
                    />
                    <StatCard
                        label="Vendors reported"
                        value={`${summary.reported} of ${summary.active_vendors}`}
                        icon={PhoneCall}
                        footnote={
                            pending.length
                                ? `${pending.length} still to call`
                                : summary.active_vendors
                                  ? 'Everyone has reported'
                                  : 'Add vendors to get started'
                        }
                    />
                </div>

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                    {/* Rates, lowest first */}
                    <Panel className="xl:col-span-2">
                        <PanelHeader
                            title={`Rates for ${formatDayShort(date)}`}
                            description="Lowest first, so the best vendor to buy from is on top."
                        />
                        {rates.length === 0 ? (
                            <div className="m-5 flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center sm:m-6">
                                <TrendingDown className="size-8 text-muted-foreground" />
                                <p className="mt-3 font-semibold">
                                    No rates for this day yet
                                </p>
                                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                    Call your vendors and enter their rates, or
                                    let them send{' '}
                                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-bold">
                                        RATE 520
                                    </code>{' '}
                                    on WhatsApp.
                                </p>
                            </div>
                        ) : (
                            <ol className="mt-4 divide-y border-t">
                                {rates.map((rate, i) => {
                                    const isLowest =
                                        rate.rate === summary.lowest;

                                    return (
                                        <li
                                            key={rate.id}
                                            className={cn(
                                                'relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 sm:px-6 md:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]',
                                                isLowest &&
                                                    'bg-status-good/[0.06]',
                                            )}
                                        >
                                            {isLowest && (
                                                <span className="absolute inset-y-0 left-0 w-1 bg-status-good" />
                                            )}
                                            <span
                                                className={cn(
                                                    'flex size-8 items-center justify-center rounded-full text-sm font-bold tabular-nums',
                                                    isLowest
                                                        ? 'bg-status-good text-white'
                                                        : 'bg-muted text-muted-foreground',
                                                )}
                                            >
                                                {i + 1}
                                            </span>

                                            <div className="min-w-0">
                                                <p className="flex flex-wrap items-center gap-2 font-semibold">
                                                    <span className="truncate">
                                                        {rate.vendor.name}
                                                    </span>
                                                    {isLowest && (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-status-good/15 px-2 py-0.5 text-[11px] font-bold text-status-good-text">
                                                            <BadgeCheck className="size-3.5" />
                                                            Lowest
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                                    {rate.vendor.phone_display}
                                                    {rate.note && (
                                                        <>
                                                            {' · '}
                                                            <span className="italic">
                                                                {rate.note}
                                                            </span>
                                                        </>
                                                    )}
                                                </p>
                                            </div>

                                            {/* Rate (+ change) */}
                                            <div className="text-right md:text-left">
                                                <p className="text-lg leading-tight font-bold tabular-nums">
                                                    {formatRate(rate.rate)}
                                                    <span className="text-xs font-medium text-muted-foreground">
                                                        /kg
                                                    </span>
                                                </p>
                                                <Change
                                                    rate={rate.rate}
                                                    previous={
                                                        rate.previous_rate
                                                    }
                                                />
                                            </div>

                                            {/* Details */}
                                            <div className="col-start-2 row-start-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:col-start-auto md:row-start-auto md:flex-col md:items-start md:gap-1">
                                                <SourceBadge
                                                    source={rate.source}
                                                />
                                                <span className="tabular-nums">
                                                    {rate.quantity !== null &&
                                                        `${formatNumber(rate.quantity)} birds · `}
                                                    {rate.updated_at &&
                                                        formatTime(
                                                            rate.updated_at,
                                                        )}
                                                </span>
                                            </div>

                                            {/* Actions */}
                                            <div className="col-start-3 row-start-2 flex justify-end gap-1 md:col-start-auto md:row-start-auto">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="size-8 rounded-lg"
                                                    onClick={() =>
                                                        openEdit(rate)
                                                    }
                                                    aria-label={`Edit rate for ${rate.vendor.name}`}
                                                >
                                                    <Pencil />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="size-8 rounded-lg text-muted-foreground hover:text-destructive"
                                                    onClick={() =>
                                                        setDeleting(rate)
                                                    }
                                                    aria-label={`Remove rate for ${rate.vendor.name}`}
                                                >
                                                    <Trash2 />
                                                </Button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                    </Panel>

                    {/* Vendors still to report */}
                    <Panel>
                        <PanelHeader
                            title="Still to call"
                            description={
                                pending.length
                                    ? `${pending.length} active vendor${pending.length === 1 ? " hasn't" : "s haven't"} sent a rate for this day.`
                                    : 'Nobody left to call for this day.'
                            }
                        />
                        <div className="px-5 pt-4 pb-5 sm:px-6 sm:pb-6">
                            {summary.active_vendors === 0 ? (
                                <div className="flex flex-col items-center rounded-xl border border-dashed px-4 py-8 text-center">
                                    <Store className="size-7 text-muted-foreground" />
                                    <p className="mt-2 text-sm text-muted-foreground">
                                        You haven&apos;t added any vendors yet.
                                    </p>
                                    <Button
                                        asChild
                                        size="sm"
                                        className="mt-4 rounded-lg"
                                    >
                                        <Link href={vendorsIndex()}>
                                            <Plus />
                                            Add vendors
                                        </Link>
                                    </Button>
                                </div>
                            ) : pending.length === 0 ? (
                                <div className="flex items-center gap-3 rounded-xl bg-status-good/10 p-4 text-sm font-medium text-status-good-text">
                                    <BadgeCheck className="size-5 shrink-0" />
                                    Every active vendor has a rate for this day.
                                </div>
                            ) : (
                                <ul className="divide-y">
                                    {pending.map((vendor) => (
                                        <li
                                            key={vendor.id}
                                            className="py-3 first:pt-0 last:pb-0"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-semibold">
                                                        {vendor.name}
                                                    </p>
                                                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                                                        {vendor.phone_display}
                                                        {vendor.contact_person &&
                                                            ` · ${vendor.contact_person}`}
                                                    </p>
                                                </div>
                                                <ContactButtons
                                                    phone={vendor.phone}
                                                    name={vendor.name}
                                                />
                                            </div>
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="mt-2.5 w-full rounded-lg"
                                                onClick={() =>
                                                    openNew({
                                                        vendor_id: vendor.id,
                                                        vendor_name:
                                                            vendor.name,
                                                    })
                                                }
                                            >
                                                <Plus />
                                                Enter rate
                                            </Button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </Panel>
                </div>
            </div>

            <RateFormDialog
                open={dialog.open}
                onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
                vendors={vendors}
                date={date}
                initial={dialog.initial}
            />

            <ConfirmDeleteDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Remove this rate?"
                description={
                    deleting
                        ? `${deleting.vendor.name}'s rate of ${formatRate(deleting.rate)}/kg for ${formatDayShort(date)} will be removed.`
                        : ''
                }
                confirmLabel="Remove"
                action={
                    deleting
                        ? DailyRateController.destroy.form(deleting.id)
                        : null
                }
            />
        </>
    );
}

Rates.layout = {
    breadcrumbs: [{ title: 'Daily rates', href: ratesIndex() }],
};
