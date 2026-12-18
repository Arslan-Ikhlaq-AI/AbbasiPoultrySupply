import { Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowDown,
    ArrowRight,
    ArrowUp,
    BadgeCheck,
    CalendarCheck,
    CheckCircle2,
    Check,
    ClipboardList,
    Copy,
    Link2,
    MapPin,
    MessageCircle,
    Minus,
    Pencil,
    Phone,
    PhoneCall,
    Plus,
    Scale,
    ShoppingCart,
    StickyNote,
    Store,
    Trash2,
    TrendingDown,
    TrendingUp,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import DailyRateController from '@/actions/App/Http/Controllers/DailyRateController';
import {
    DateStepper,
    FormDialog,
    Page,
    Pill,
    PostButton,
} from '@/components/app';
import {
    ContactButtons,
    RATE_MESSAGE,
    RATE_MESSAGE_LINES,
    RATE_TEMPLATES,
} from '@/components/purchasing/contact-buttons';
import type { RateFormValues } from '@/components/purchasing/rate-form-dialog';
import { RateFormDialog } from '@/components/purchasing/rate-form-dialog';
import { vendorFormMessage } from '@/components/form-link';
import { VendorKindPill } from '@/components/purchasing/vendor-kind';
import { Button } from '@/components/ui/button';
import { useClipboard } from '@/hooks/use-clipboard';
import {
    addDays,
    formatDayShort,
    formatNumber,
    formatRate,
    formatTime,
} from '@/lib/format';
import { t } from '@/lib/i18n';
import {
    PER_UNIT_LABEL,
    POULTRY,
    POULTRY_TYPES,
    rateSuffix,
    toTradeRate,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
import { index as ratesIndex } from '@/routes/rates';
import { index as vendorsIndex } from '@/routes/vendors';
import type { DateNavProps, Farm, Rate, VendorMini } from '@/types/app';
import type { RatesSummary, VendorOption } from '@/types/purchasing';

type RateRow = Rate & { previous_rate: number | null };

/** A vendor still to send a rate, with their own rate form link. */
type PendingVendor = VendorMini & { form_url: string };

/** List rates by the day they were given, or by the day they settle (we buy at them). */
type View = 'given' | 'settlement';

type Props = DateNavProps & {
    by: View;
    /** The day to plan the purchase for: when the chosen rates settle. */
    planDate: string;
    type: PoultryType;
    /** Rates received today, per poultry type. */
    typeCounts: Record<PoultryType, number>;
    rates: RateRow[];
    pending: PendingVendor[];
    vendors: VendorOption[];
    summary: RatesSummary;
};

/** What each type's rate is quoted per, under its name in the tabs. */
const PER = PER_UNIT_LABEL;

/** Broiler and "given on" are the defaults, so the URL stays short. */
function ratesUrl(date: string, type: PoultryType, by: View): string {
    return ratesIndex.url({
        query: {
            date,
            ...(type === 'broiler' ? {} : { type }),
            ...(by === 'settlement' ? { by } : {}),
        },
    });
}

/** "Given on" / "Settles on": which date the page lists rates by. */
function ViewSwitch({
    value,
    onChange,
}: {
    value: View;
    onChange: (view: View) => void;
}) {
    const options: { value: View; label: string }[] = [
        { value: 'given', label: t('Given on') },
        { value: 'settlement', label: t('Settles on') },
    ];

    return (
        <div
            role="radiogroup"
            aria-label={t('List rates by')}
            className="inline-grid grid-cols-2 gap-1 rounded-xl border bg-muted/60 p-1"
        >
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={option.value === value}
                    onClick={() => onChange(option.value)}
                    className={cn(
                        'h-9 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                        option.value === value
                            ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}

/** The other date of a rate: when it settles (or, looking by settlement, when it was given). */
function DatePill({ rate, by }: { rate: Rate; by: View }) {
    const sameDay = rate.date === rate.settlement_date;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
                sameDay
                    ? 'bg-status-warning/12 text-status-warning-text'
                    : 'bg-brand-blue/10 text-brand-blue dark:text-blue-300',
            )}
            title={t('Given on :given · settles on :settles', {
                given: formatDayShort(rate.date),
                settles: formatDayShort(rate.settlement_date),
            })}
        >
            <CalendarCheck className="size-3" aria-hidden="true" />
            {by === 'settlement'
                ? t('Given :date', { date: formatDayShort(rate.date) })
                : t('Settles :date', {
                      date: formatDayShort(rate.settlement_date),
                  })}
        </span>
    );
}

/* -------------------------------------------------------------------------- */
/* Toolbar                                                                    */
/* -------------------------------------------------------------------------- */

/** How many rates came in today for a type. */
function Count({
    value,
    selected,
    className,
}: {
    value: number;
    selected: boolean;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'min-w-5 shrink-0 rounded-full px-1.5 py-0.5 text-center text-[11px] leading-none font-bold tabular-nums',
                selected
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-card text-muted-foreground',
                className,
            )}
        >
            {value}
        </span>
    );
}

/** Broiler / Breeder / Layer, each with the unit it is quoted in and today's count. */
function TypeTabs({
    value,
    counts,
    onChange,
}: {
    value: PoultryType;
    counts: Record<PoultryType, number>;
    onChange: (type: PoultryType) => void;
}) {
    return (
        <div
            role="radiogroup"
            aria-label={t('Poultry type')}
            className="grid grid-cols-3 gap-1 rounded-2xl border bg-muted/60 p-1 xl:inline-grid xl:min-w-[34rem]"
        >
            {POULTRY_TYPES.map((info) => {
                const Icon = info.icon;
                const selected = info.value === value;

                return (
                    <button
                        key={info.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChange(info.value)}
                        className={cn(
                            'flex min-h-14 min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 text-start transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:px-3.5',
                            selected
                                ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                                : 'text-muted-foreground hover:bg-card/60 hover:text-foreground',
                        )}
                    >
                        <span
                            className={cn(
                                'hidden size-9 shrink-0 items-center justify-center rounded-lg transition-colors sm:flex',
                                selected ? info.chip : 'bg-card/70',
                            )}
                        >
                            <Icon className="size-[18px]" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 leading-tight">
                            <span className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-bold">
                                    {info.label}
                                </span>
                                {/* On a phone the count sits by the name, so the unit has room. */}
                                <Count
                                    value={counts[info.value] ?? 0}
                                    selected={selected}
                                    className="sm:hidden"
                                />
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] font-medium text-muted-foreground">
                                {PER[info.tradeUnit]}
                            </span>
                        </span>
                        <Count
                            value={counts[info.value] ?? 0}
                            selected={selected}
                            className="hidden sm:inline-block"
                        />
                    </button>
                );
            })}
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* Summary                                                                    */
/* -------------------------------------------------------------------------- */

function Stat({
    icon: Icon,
    label,
    value,
    suffix,
    footnote,
    tone,
    children,
}: {
    icon: LucideIcon;
    label: string;
    value: string;
    suffix?: string;
    footnote: string;
    tone?: 'good';
    children?: ReactNode;
}) {
    return (
        <div className="relative flex min-w-0 flex-col bg-card px-4 py-4 sm:px-5 sm:py-5">
            {tone === 'good' && (
                <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-0.5 bg-status-good"
                />
            )}
            <p className="flex items-start gap-2 text-xs leading-snug font-semibold text-muted-foreground">
                <Icon
                    className={cn(
                        'size-4 shrink-0',
                        tone === 'good' && 'text-status-good-text',
                    )}
                    aria-hidden="true"
                />
                <span className="min-w-0">{label}</span>
            </p>
            <p
                className={cn(
                    'mt-2 flex flex-wrap items-baseline gap-x-1 text-xl font-bold tracking-tight tabular-nums sm:text-2xl',
                    tone === 'good' && value !== '—' && 'text-status-good-text',
                )}
            >
                {value}
                {suffix && value !== '—' && (
                    <span className="text-xs font-semibold tracking-normal text-muted-foreground sm:text-sm">
                        {suffix}
                    </span>
                )}
            </p>
            {children}
            <p
                className="mt-1.5 truncate text-xs text-muted-foreground"
                title={footnote}
            >
                {footnote}
            </p>
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* One vendor's rate                                                          */
/* -------------------------------------------------------------------------- */

/** How the rate moved since the vendor's last one. Lower is good: we are buying. */
function Change({
    rate,
    previous,
    suffix,
}: {
    rate: number;
    previous: number | null;
    suffix: string;
}) {
    const base =
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap tabular-nums';

    if (previous === null) {
        return (
            <span
                className={cn(
                    base,
                    'bg-brand-blue/10 text-brand-blue dark:text-blue-300',
                )}
            >
                {t('New')}
            </span>
        );
    }

    const diff = Math.round((rate - previous) * 100) / 100;

    if (diff === 0) {
        return (
            <span className={cn(base, 'bg-muted text-muted-foreground')}>
                <Minus className="size-3" aria-hidden="true" />
                {t('Same as before')}
            </span>
        );
    }

    const cheaper = diff < 0;
    const Icon = cheaper ? ArrowDown : ArrowUp;

    return (
        <span
            className={cn(
                base,
                cheaper
                    ? 'bg-status-good/12 text-status-good-text'
                    : 'bg-status-critical/10 text-status-critical-text',
            )}
            title={t('Before: :previous:suffix', {
                previous: formatRate(previous),
                suffix,
            })}
        >
            <Icon className="size-3" aria-hidden="true" />
            {cheaper
                ? t(':rate less', { rate: formatRate(Math.abs(diff)) })
                : t(':rate more', { rate: formatRate(Math.abs(diff)) })}
        </span>
    );
}

function SourceBadge({ source }: { source: Rate['source'] }) {
    if (source === 'form') {
        return (
            <span className="inline-flex items-center gap-1 font-semibold text-brand-blue dark:text-blue-300">
                <Link2 className="size-3.5" aria-hidden="true" />
                {t('Rate form')}
            </span>
        );
    }

    return source === 'whatsapp' ? (
        <span className="inline-flex items-center gap-1 font-semibold text-[#128c4b] dark:text-[#3ddc84]">
            <MessageCircle className="size-3.5" aria-hidden="true" />
            {t('WhatsApp')}
        </span>
    ) : (
        <span className="inline-flex items-center gap-1">
            <PhoneCall className="size-3.5" aria-hidden="true" />
            {t('Typed in')}
        </span>
    );
}

/** Where to collect: farm name, address and a tap-to-call number. */
function FarmLine({ farm }: { farm: Farm }) {
    return (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <MapPin
                className="size-3.5 shrink-0 text-brand-orange"
                aria-hidden="true"
            />
            <span className="sr-only">{t('Farm to collect from')}:</span>
            {farm.name && (
                <span className="font-semibold text-foreground">
                    {farm.name}
                </span>
            )}
            {farm.address && (
                <>
                    {farm.name && <Dot />}
                    <span className="text-muted-foreground">
                        {farm.address}
                    </span>
                </>
            )}
            {farm.phone && (
                <>
                    {(farm.name || farm.address) && <Dot />}
                    <a
                        href={`tel:${/^\d+$/.test(farm.phone) ? '+' : ''}${farm.phone}`}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                        <Phone className="size-3" aria-hidden="true" />
                        <bdi dir="ltr" className="tabular-nums">
                            {farm.phone_display}
                        </bdi>
                    </a>
                </>
            )}
        </p>
    );
}

function Dot() {
    return (
        <span
            aria-hidden="true"
            className="size-1 shrink-0 rounded-full bg-muted-foreground/40"
        />
    );
}

/** The rows switch from stacked to one line when the card is wide enough. */
const ROW_GRID =
    'grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-x-3 @3xl:grid-cols-[2rem_minmax(0,1fr)_10rem_14rem] @3xl:gap-x-5';

function RateItem({
    rate,
    by,
    rank,
    isLowest,
    onEdit,
    onDelete,
}: {
    rate: RateRow;
    by: View;
    rank: number;
    isLowest: boolean;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const type = rate.poultry_type;
    const suffix = rateSuffix(type);
    const quoted = toTradeRate(type, rate.rate);
    const previous =
        rate.previous_rate === null
            ? null
            : toTradeRate(type, rate.previous_rate);

    return (
        <li
            className={cn(
                ROW_GRID,
                'relative items-start gap-y-3 px-4 py-4 transition-colors sm:px-6 @3xl:items-center',
                rate.is_selected
                    ? 'bg-status-good/[0.05]'
                    : 'hover:bg-muted/30',
            )}
        >
            {rate.is_selected && (
                <span
                    aria-hidden="true"
                    className="absolute inset-y-0 start-0 w-[3px] bg-status-good"
                />
            )}

            <span
                className={cn(
                    'flex size-8 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                    isLowest
                        ? 'bg-status-good text-white'
                        : 'bg-muted text-muted-foreground',
                )}
                aria-label={t('Number :i', { i: rank })}
            >
                {rank}
            </span>

            {/* Who */}
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                        className="truncate font-semibold"
                        title={rate.vendor.name}
                    >
                        {rate.vendor.name}
                    </span>
                    {isLowest && (
                        <Pill tone="good" icon={BadgeCheck}>
                            {t('Lowest')}
                        </Pill>
                    )}
                    <VendorKindPill kind={rate.vendor.kind} brokerOnly />
                    <DatePill rate={rate} by={by} />
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <bdi dir="ltr" className="tabular-nums">
                        {rate.vendor.phone_display}
                    </bdi>
                    {rate.quantity !== null && (
                        <>
                            <Dot />
                            <span className="tabular-nums">
                                {t(':quantity birds', {
                                    quantity: formatNumber(rate.quantity),
                                })}
                            </span>
                        </>
                    )}
                    <Dot />
                    <SourceBadge source={rate.source} />
                    {rate.updated_at && (
                        <span className="tabular-nums">
                            {formatTime(rate.updated_at)}
                        </span>
                    )}
                </p>
                {rate.farm && <FarmLine farm={rate.farm} />}
                {rate.note && (
                    <p className="mt-2 flex w-fit max-w-full items-start gap-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
                        <StickyNote
                            className="mt-px size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="min-w-0 break-words">{rate.note}</span>
                    </p>
                )}
            </div>

            {/* Rate, as vendors quote it (+ per kg for broiler) and the change */}
            <div className="text-end">
                <p className="text-lg leading-tight font-bold whitespace-nowrap tabular-nums">
                    {formatRate(quoted)}
                    <span className="ms-0.5 text-xs font-medium text-muted-foreground">
                        {suffix}
                    </span>
                </p>
                {quoted !== rate.rate && (
                    <p className="mt-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatRate(rate.rate)}
                        {t('/kg')}
                    </p>
                )}
                <div className="mt-1.5">
                    <Change rate={quoted} previous={previous} suffix={suffix} />
                </div>
            </div>

            {/* Actions */}
            <div className="col-span-2 col-start-2 flex items-center gap-2 @3xl:col-span-1 @3xl:col-start-auto @3xl:justify-end">
                <PostButton
                    action={DailyRateController.select.form(rate.id)}
                    data={{ selected: !rate.is_selected }}
                    variant="outline"
                    aria-pressed={rate.is_selected}
                    title={t('Buy from this vendor')}
                    className={cn(
                        'h-10 flex-1 rounded-xl px-3.5 font-semibold @3xl:w-32 @3xl:flex-none',
                        rate.is_selected &&
                            'border-status-good/40 bg-status-good/10 text-status-good-text hover:bg-status-good/15 hover:text-status-good-text',
                    )}
                >
                    {/* The long words while the row is stacked, short ones on one line. */}
                    {rate.is_selected ? (
                        <>
                            <CheckCircle2 />
                            <span className="@3xl:hidden">
                                {t('Chosen for today')}
                            </span>
                            <span className="hidden @3xl:inline">
                                {t('Chosen')}
                            </span>
                        </>
                    ) : (
                        <>
                            <ShoppingCart />
                            <span className="@3xl:hidden">
                                {t('Buy from this vendor')}
                            </span>
                            <span className="hidden @3xl:inline">
                                {t('Choose')}
                            </span>
                        </>
                    )}
                </PostButton>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 rounded-xl text-muted-foreground hover:text-foreground"
                    onClick={onEdit}
                    aria-label={t('Change rate for :name', {
                        name: rate.vendor.name,
                    })}
                    title={t('Change rate for :name', {
                        name: rate.vendor.name,
                    })}
                >
                    <Pencil />
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={onDelete}
                    aria-label={t('Remove rate for :name', {
                        name: rate.vendor.name,
                    })}
                    title={t('Remove rate for :name', {
                        name: rate.vendor.name,
                    })}
                >
                    <Trash2 />
                </Button>
            </div>
        </li>
    );
}

/* -------------------------------------------------------------------------- */
/* Side column                                                                */
/* -------------------------------------------------------------------------- */

/** What a vendor can send on WhatsApp so the rate is saved by itself. */
function WhatsAppCard() {
    const [copied, copy] = useClipboard();
    const isCopied = copied === RATE_MESSAGE;

    return (
        <section className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#25d366]/12 text-[#128c4b] dark:text-[#3ddc84]">
                    <MessageCircle className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-bold">
                        {t('Vendors can send the rate on WhatsApp')}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {t(
                            'Messages like these are saved as rates by themselves.',
                        )}
                    </p>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copy(RATE_MESSAGE)}
                    className={cn(
                        'h-8 shrink-0 rounded-lg px-2 text-xs font-semibold',
                        isCopied
                            ? 'text-status-good-text'
                            : 'text-muted-foreground',
                    )}
                >
                    {isCopied ? <Check /> : <Copy />}
                    {isCopied ? t('Copied') : t('Copy')}
                </Button>
            </div>

            {/* One full message, each line with what it is */}
            <ol className="mt-4 overflow-hidden rounded-xl border bg-muted/30">
                {RATE_MESSAGE_LINES.map(({ line, explain }, i) => (
                    <li
                        key={line}
                        className="flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0"
                    >
                        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-card text-[10px] font-bold text-muted-foreground tabular-nums ring-1 ring-border">
                            {i + 1}
                        </span>
                        <div className="min-w-0">
                            <p className="text-[11px] font-medium text-muted-foreground">
                                {explain}
                            </p>
                            <code className="block font-mono text-xs font-bold break-words text-foreground">
                                {line}
                            </code>
                        </div>
                    </li>
                ))}
            </ol>

            <p className="mt-3 text-xs text-muted-foreground">
                {t('First line for the other types:')}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
                {RATE_TEMPLATES.slice(1).map((template) => (
                    <code
                        key={template}
                        className="rounded-lg border bg-muted/50 px-2.5 py-1 font-mono text-xs font-semibold text-foreground"
                    >
                        {template}
                    </code>
                ))}
            </div>
        </section>
    );
}

function StillToCall({
    pending,
    activeVendors,
    onEnterRate,
}: {
    pending: PendingVendor[];
    activeVendors: number;
    onEnterRate: (vendor: VendorMini) => void;
}) {
    return (
        <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card">
            <header className="flex items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                    <h2 className="text-base font-bold">
                        {t('Still to call')}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {pending.length
                            ? pending.length === 1
                                ? t(
                                      ':count vendor has not sent any rate for this day.',
                                      { count: pending.length },
                                  )
                                : t(
                                      ':count vendors have not sent any rate for this day.',
                                      { count: pending.length },
                                  )
                            : t('Nobody left to call for this day.')}
                    </p>
                </div>
                {pending.length > 0 && (
                    <span className="shrink-0 rounded-full bg-status-warning/20 px-2.5 py-0.5 text-xs font-bold text-status-warning-text tabular-nums">
                        {pending.length}
                    </span>
                )}
            </header>

            {activeVendors === 0 ? (
                <div className="border-t px-5 py-8 text-center">
                    <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        <Store className="size-5" aria-hidden="true" />
                    </span>
                    <p className="mt-3 text-sm font-bold">
                        {t('No vendors yet')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        {t('Add the farms and brokers you buy from.')}
                    </p>
                    <Button
                        asChild
                        className="mt-4 h-10 rounded-xl px-4 font-semibold"
                    >
                        <Link href={vendorsIndex()}>
                            <Plus />
                            {t('Add vendors')}
                        </Link>
                    </Button>
                </div>
            ) : pending.length === 0 ? (
                <div className="mx-5 mb-5 flex items-center gap-3 rounded-xl bg-status-good/10 p-4 text-sm font-semibold text-status-good-text">
                    <BadgeCheck
                        className="size-5 shrink-0"
                        aria-hidden="true"
                    />
                    {t('Every vendor has sent a rate for this day.')}
                </div>
            ) : (
                <ul className="divide-y border-t">
                    {pending.map((vendor) => (
                        <li
                            key={vendor.id}
                            className="flex items-center gap-2 px-5 py-3"
                        >
                            <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-2 text-sm font-semibold">
                                    <span
                                        className="truncate"
                                        title={vendor.name}
                                    >
                                        {vendor.name}
                                    </span>
                                    <VendorKindPill
                                        kind={vendor.kind}
                                        brokerOnly
                                    />
                                </p>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                    <bdi dir="ltr" className="tabular-nums">
                                        {vendor.phone_display}
                                    </bdi>
                                    {vendor.contact_person &&
                                        ` · ${vendor.contact_person}`}
                                </p>
                            </div>
                            <ContactButtons
                                phone={vendor.phone}
                                name={vendor.name}
                                message={vendorFormMessage(vendor.form_url)}
                            />
                            <Button
                                variant="ghost"
                                size="icon"
                                className="size-10 shrink-0 rounded-xl bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                                onClick={() => onEnterRate(vendor)}
                                aria-label={t('Enter rate for :name', {
                                    name: vendor.name,
                                })}
                                title={t('Enter rate for :name', {
                                    name: vendor.name,
                                })}
                            >
                                <Plus className="size-[18px]" />
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export default function Rates({
    type,
    typeCounts,
    rates,
    pending,
    vendors,
    summary,
    by,
    planDate,
    ...nav
}: Props) {
    const { date, today } = nav;
    const bySettlement = by === 'settlement';
    const [dialog, setDialog] = useState<{
        open: boolean;
        initial: RateFormValues;
    }>({ open: false, initial: {} });
    const [deleting, setDeleting] = useState<RateRow | null>(null);

    const info = POULTRY[type];
    const TypeIcon = info.icon;
    const suffix = rateSuffix(type);
    const lowestVendors = rates
        .filter((r) => r.rate === summary.lowest)
        .map((r) => r.vendor.name);
    const highest = rates.find((r) => r.rate === summary.highest);

    /** A summary rate (per kg / per piece) the way vendors quote it. */
    const quoted = (value: number | null) =>
        value === null ? '—' : formatRate(toTradeRate(type, value));

    const openNew = (initial: RateFormValues = {}) =>
        setDialog({ open: true, initial });

    const openEdit = (rate: RateRow) =>
        setDialog({
            open: true,
            initial: {
                id: rate.id,
                rate_date: rate.date,
                settlement_date: rate.settlement_date,
                vendor_id: rate.vendor.id,
                vendor_name: rate.vendor.name,
                poultry_type: rate.poultry_type,
                rate: rate.rate,
                quantity: rate.quantity,
                note: rate.note,
                farm: rate.farm,
            },
        });

    const chosenShare =
        summary.reported > 0 ? (summary.selected / summary.reported) * 100 : 0;

    return (
        <Page
            eyebrow={t('Buy')}
            title={t('Vendor rates')}
            description={t(
                "Today's rates from your vendors. The lowest rate is on top. Tick the vendors you will buy from. A rate given today settles tomorrow: that day's purchase plan and reports use it.",
            )}
            actions={
                <Button
                    onClick={() => openNew()}
                    className="h-11 rounded-xl px-5 font-semibold shadow-sm"
                >
                    <Plus />
                    {t('Enter rate')}
                </Button>
            }
        >
            {/* Type and day */}
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <TypeTabs
                    value={type}
                    counts={typeCounts}
                    onChange={(next) =>
                        router.get(
                            ratesUrl(date, next, by),
                            {},
                            { preserveScroll: true },
                        )
                    }
                />
                <div className="flex flex-wrap items-center gap-2 sm:self-start xl:self-auto">
                    <ViewSwitch
                        value={by}
                        onChange={(next) =>
                            router.get(
                                // Same rates either way: given today = settles tomorrow.
                                ratesUrl(
                                    next === by
                                        ? date
                                        : addDays(
                                              date,
                                              next === 'settlement' ? 1 : -1,
                                          ),
                                    type,
                                    next,
                                ),
                                {},
                                { preserveScroll: true },
                            )
                        }
                    />
                    <DateStepper
                        {...nav}
                        href={(d) => ratesUrl(d, type, by)}
                        // Rates for tomorrow's settlement come in today.
                        allowFuture={bySettlement}
                    />
                </div>
            </div>

            {/* Summary */}
            <section
                aria-label={t('Summary')}
                className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border shadow-card xl:grid-cols-4"
            >
                <Stat
                    tone="good"
                    icon={TrendingDown}
                    label={t('Lowest :label rate', {
                        label: info.label.toLowerCase(),
                    })}
                    value={quoted(summary.lowest)}
                    suffix={suffix}
                    footnote={
                        lowestVendors.length
                            ? lowestVendors.join(', ')
                            : t('No rates yet')
                    }
                />
                <Stat
                    icon={Scale}
                    label={t('Average rate')}
                    value={quoted(summary.average)}
                    suffix={suffix}
                    footnote={
                        summary.reported === 1
                            ? t('From :reported vendor', {
                                  reported: summary.reported,
                              })
                            : t('From :reported vendors', {
                                  reported: summary.reported,
                              })
                    }
                />
                <Stat
                    icon={TrendingUp}
                    label={t('Highest rate')}
                    value={quoted(summary.highest)}
                    suffix={suffix}
                    footnote={highest?.vendor.name ?? t('No rates yet')}
                />
                <Stat
                    icon={ShoppingCart}
                    label={t('Chosen to buy from')}
                    value={t(':selected of :total', {
                        selected: summary.selected,
                        total: summary.reported,
                    })}
                    footnote={
                        pending.length
                            ? pending.length === 1
                                ? t(':count vendor still to call', {
                                      count: pending.length,
                                  })
                                : t(':count vendors still to call', {
                                      count: pending.length,
                                  })
                            : summary.active_vendors
                              ? t('Every vendor has sent a rate')
                              : t('Add vendors to get started')
                    }
                >
                    <div
                        className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                    >
                        <div
                            className="h-full rounded-full bg-status-good transition-[width] duration-500"
                            style={{ width: `${chosenShare}%` }}
                        />
                    </div>
                </Stat>
            </section>

            {/* Next step: once a vendor is chosen, go and plan the purchase */}
            {summary.selected > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-status-good/30 bg-status-good/[0.06] px-4 py-3 sm:px-5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-status-good/15 text-status-good-text">
                        <CheckCircle2 className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1 basis-48">
                        <p className="text-sm font-bold">
                            {summary.selected === 1
                                ? t(':selected :label vendor chosen', {
                                      selected: summary.selected,
                                      label: info.label.toLowerCase(),
                                  })
                                : t(':selected :label vendors chosen', {
                                      selected: summary.selected,
                                      label: info.label.toLowerCase(),
                                  })}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {t('Next: say how much to buy from each one.')}
                        </p>
                    </div>
                    <Button
                        asChild
                        className="h-10 w-full rounded-xl px-4 font-semibold sm:w-auto"
                    >
                        <Link
                            href={purchasePlanIndex.url({
                                query: { date: planDate },
                            })}
                        >
                            <ClipboardList />
                            {planDate === today
                                ? t("Plan today's purchase")
                                : t('Plan purchase for :date', {
                                      date: formatDayShort(planDate),
                                  })}
                            <ArrowRight />
                        </Link>
                    </Button>
                </div>
            )}

            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
                {/* Rates, lowest first */}
                <section className="@container flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-card">
                    <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
                        <div className="flex min-w-0 items-center gap-3">
                            <span
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                    info.chip,
                                )}
                            >
                                <TypeIcon
                                    className="size-5"
                                    aria-hidden="true"
                                />
                            </span>
                            <div className="min-w-0">
                                <h2 className="truncate text-base font-bold">
                                    {bySettlement
                                        ? t(':label rates settling :date', {
                                              label: info.label,
                                              date: formatDayShort(date),
                                          })
                                        : t(':label rates given :date', {
                                              label: info.label,
                                              date: formatDayShort(date),
                                          })}
                                </h2>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {bySettlement
                                        ? t(
                                              'Lowest first. These rates are used in the purchase plan and reports of this day.',
                                          )
                                        : t(
                                              'Lowest first, so the best vendor to buy from is on top.',
                                          )}
                                </p>
                            </div>
                        </div>
                        <span className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                            {t('Rates in Rs :per', {
                                per: PER[info.tradeUnit],
                            })}
                        </span>
                    </header>

                    {rates.length === 0 ? (
                        <div className="flex flex-col items-center border-t px-6 py-14 text-center">
                            <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                                <TrendingDown
                                    className="size-6"
                                    aria-hidden="true"
                                />
                            </span>
                            <p className="mt-4 text-base font-bold">
                                {t('No :label rates for this day yet', {
                                    label: info.label.toLowerCase(),
                                })}
                            </p>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                {t(
                                    'Call your vendors and press “Enter rate”, or let them send it on WhatsApp.',
                                )}
                            </p>
                            <Button
                                onClick={() => openNew()}
                                className="mt-5 h-11 rounded-xl px-5 font-semibold"
                            >
                                <Plus />
                                {t('Enter rate')}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <div
                                aria-hidden="true"
                                className={cn(
                                    ROW_GRID,
                                    'hidden border-y bg-muted/40 px-6 py-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase @3xl:grid',
                                )}
                            >
                                <span>#</span>
                                <span>{t('Vendor')}</span>
                                <span className="text-end">{t('Rate')}</span>
                                <span className="text-end">{t('Action')}</span>
                            </div>
                            <ol className="divide-y border-t @3xl:border-t-0">
                                {rates.map((rate, i) => (
                                    <RateItem
                                        key={rate.id}
                                        rate={rate}
                                        by={by}
                                        rank={i + 1}
                                        isLowest={rate.rate === summary.lowest}
                                        onEdit={() => openEdit(rate)}
                                        onDelete={() => setDeleting(rate)}
                                    />
                                ))}
                            </ol>
                        </>
                    )}
                </section>

                <div className="grid gap-6">
                    <StillToCall
                        pending={pending}
                        activeVendors={summary.active_vendors}
                        onEnterRate={(vendor) =>
                            openNew({
                                vendor_id: vendor.id,
                                vendor_name: vendor.name,
                            })
                        }
                    />
                    {summary.active_vendors > 0 && <WhatsAppCard />}
                </div>
            </div>

            <RateFormDialog
                open={dialog.open}
                onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
                vendors={vendors}
                // A new rate is given today and settles tomorrow; looking by
                // settlement, it settles on this day and was given the day before.
                date={bySettlement ? addDays(date, -1) : date}
                settlementDate={bySettlement ? date : addDays(date, 1)}
                view={by}
                type={type}
                initial={dialog.initial}
            />

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Remove this rate?')}
                description={
                    deleting
                        ? t(
                              ":name's :label rate of :rate:suffix settling :date will be removed.",
                              {
                                  name: deleting.vendor.name,
                                  label: info.label.toLowerCase(),
                                  rate: formatRate(
                                      toTradeRate(type, deleting.rate),
                                  ),
                                  suffix,
                                  date: formatDayShort(
                                      deleting.settlement_date,
                                  ),
                              },
                          )
                        : ''
                }
                action={
                    deleting
                        ? DailyRateController.destroy.form(deleting.id)
                        : null
                }
                submitLabel={t('Remove')}
                destructive
            />
        </Page>
    );
}

Rates.layout = {
    breadcrumbs: [{ title: t('Vendor rates'), href: ratesIndex() }],
};
