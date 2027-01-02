import { Form, Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    BadgeCheck,
    Check,
    CheckCircle2,
    CircleSlash,
    ClipboardCheck,
    ClipboardList,
    Copy,
    FlaskConical,
    HelpCircle,
    KeyRound,
    MessageCircle,
    Mic,
    PlugZap,
    RefreshCw,
    Repeat2,
    Send,
    Store,
    TrendingDown,
    UserRound,
    UserX,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import WhatsAppController from '@/actions/App/Http/Controllers/WhatsAppController';
import {
    EmptyState,
    Page,
    Pill,
    PostButton,
    TypeBadge,
} from '@/components/app';
import type { Tone } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import InputError from '@/components/input-error';
import { RichText } from '@/components/rich-text';
import { MessageTemplates } from '@/components/setup/message-templates';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectSeparator,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useClipboard } from '@/hooks/use-clipboard';
import { formatDayShort, formatNumber, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { formatTradeRate, rateSuffix } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import { index as ordersIndex } from '@/routes/orders';
import { index as ratesIndex } from '@/routes/rates';
import { index as whatsappIndex } from '@/routes/whatsapp';
import type { OrderStatus } from '@/types/app';

type MessageStatus =
    | 'saved'
    | 'order_created'
    | 'needs_review'
    | 'duplicate'
    | 'unknown_vendor'
    | 'inactive_vendor'
    | 'invalid_format'
    | 'unsupported';

type Message = {
    id: number;
    received_at: string;
    /** Digits with country code, e.g. 923001234567. */
    from_phone: string;
    from_display: string;
    contact_name: string | null;
    vendor: { id: number; name: string } | null;
    customer: { id: number; name: string } | null;
    body: string | null;
    source: 'webhook' | 'test';
    kind: 'rate' | 'order' | null;
    status: MessageStatus;
    /** Why it was not saved, or a hint about the order that was made. */
    error: string | null;
    resolved: boolean;
    /** Our reply to this message went out on WhatsApp. */
    replied: boolean;
    rate: {
        rate: number;
        date: string;
        quantity: number | null;
        poultry_type: PoultryType;
    } | null;
    order: {
        id: number;
        number: string;
        delivery_date: string;
        status: OrderStatus;
    } | null;
};

type Contact = { id: number; name: string; phone: string };

type Connection = {
    verify_token: string;
    signature_check: boolean;
    replies: boolean;
    /** Replies sent this month, and where the app stops so WhatsApp stays free. */
    replies_sent: number;
    reply_limit: number;
    /** Replies Meta gives for free each month. */
    free_replies: number;
    /** Only the owner may enter or change the keys. */
    can_manage: boolean;
    phone_number_id: string;
    has_access_token: boolean;
    /** What Meta said the last time the keys were checked. */
    check: {
        ok: boolean;
        checked_at: string;
        number: string | null;
        name: string | null;
        /** The address Meta sends this number's messages to. */
        sends_to: string | null;
        /** That address is this site. */
        here: boolean;
        error: string | null;
    } | null;
};

type Props = {
    webhook: { url: string; via: 'ngrok' | 'local' | 'public' };
    connection: Connection;
    messages: Message[];
    review: Message[];
    customers: Contact[];
    vendors: Contact[];
};

const statusStyles: Record<
    MessageStatus,
    { label: string; icon: LucideIcon; tone: Tone }
> = {
    saved: { label: t('Rate saved'), icon: BadgeCheck, tone: 'good' },
    order_created: {
        label: t('Order created'),
        icon: ClipboardCheck,
        tone: 'good',
    },
    needs_review: {
        label: t('Needs checking'),
        icon: AlertTriangle,
        tone: 'warning',
    },
    duplicate: {
        label: t('Sent twice, ignored'),
        icon: Repeat2,
        tone: 'muted',
    },
    unknown_vendor: { label: t('Unknown number'), icon: UserX, tone: 'muted' },
    inactive_vendor: {
        label: t('Marked inactive'),
        icon: CircleSlash,
        tone: 'muted',
    },
    invalid_format: {
        label: t("Couldn't read"),
        icon: HelpCircle,
        tone: 'muted',
    },
    unsupported: { label: t('Voice or photo'), icon: Mic, tone: 'muted' },
};

const whatsappGreen = 'text-[#128c4b] dark:text-[#3ddc84]';

/** The day (YYYY-MM-DD) a message arrived, in the business's own time. */
const dayOf = (message: Message) => message.received_at.slice(0, 10);

const senderName = (message: Message) =>
    message.vendor?.name ??
    message.customer?.name ??
    message.contact_name ??
    message.from_display;

/** "Vendor" / "Customer" marker, so it is clear who wrote. */
function SenderPill({ message }: { message: Message }) {
    if (message.vendor && message.kind !== 'order') {
        return (
            <Pill tone="muted" icon={Store}>
                {t('Vendor')}
            </Pill>
        );
    }

    if (message.customer) {
        return (
            <Pill tone="muted" icon={UserRound}>
                {t('Customer')}
            </Pill>
        );
    }

    return (
        <Pill tone="muted" icon={UserX}>
            {t('Unknown number')}
        </Pill>
    );
}

function MessageBubble({ body }: { body: string | null }) {
    return (
        <p className="inline-block max-w-full rounded-xl rounded-tl-sm bg-muted px-3 py-2 font-mono text-[13px] break-words whitespace-pre-wrap">
            {body ?? t('(no text)')}
        </p>
    );
}

/** One message a person has to deal with by hand. */
function ReviewCard({ message }: { message: Message }) {
    const toOrders =
        message.kind === 'order' ||
        (message.kind === null && message.customer !== null);
    const toRates =
        message.kind === 'rate' ||
        (message.kind === null && message.vendor !== null);
    const date = dayOf(message);

    return (
        <li className="flex flex-col gap-3 rounded-2xl border-2 border-status-warning/40 bg-status-warning/[0.06] p-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-base font-bold">
                    {senderName(message)}
                </span>
                <SenderPill message={message} />
                <span className="ms-auto text-xs text-muted-foreground tabular-nums">
                    {formatDayShort(date)}, {formatTime(message.received_at)}
                </span>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground tabular-nums">
                <bdi dir="ltr">{message.from_display}</bdi>
            </p>

            <div>
                <MessageBubble body={message.body} />
            </div>

            <p className="flex items-start gap-2 text-sm font-semibold text-status-warning-text">
                <AlertTriangle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                />
                {message.error ?? t('Please check this message.')}
            </p>

            <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                {toOrders && (
                    <Button
                        asChild
                        variant="outline"
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Link href={ordersIndex.url({ query: { date } })}>
                            <ClipboardList />
                            {t('Open orders')}
                        </Link>
                    </Button>
                )}
                {toRates && (
                    <Button
                        asChild
                        variant="outline"
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Link href={ratesIndex.url({ query: { date } })}>
                            <TrendingDown />
                            {t('Open rates')}
                        </Link>
                    </Button>
                )}
                {message.from_phone !== '' && (
                    <Button
                        asChild
                        variant="outline"
                        className={cn(
                            'h-11 rounded-xl bg-card font-semibold',
                            whatsappGreen,
                        )}
                    >
                        <a
                            href={`https://wa.me/${message.from_phone}`}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <MessageCircle />
                            {t('Reply on WhatsApp')}
                        </a>
                    </Button>
                )}
                <PostButton
                    action={WhatsAppController.resolve.form(message.id)}
                    className="ms-auto h-12 rounded-xl bg-status-good px-6 text-base font-bold text-white hover:bg-status-good/90"
                >
                    <CheckCircle2 />
                    {t('Done')}
                </PostButton>
            </div>
        </li>
    );
}

/** What came out of a message: the rate, the order, or why nothing was saved. */
function Outcome({ message }: { message: Message }) {
    const { rate, order } = message;

    if (rate) {
        return (
            <Link
                href={ratesIndex.url({
                    query: { date: rate.date, type: rate.poultry_type },
                })}
                className="flex flex-wrap items-center gap-1.5 text-xs font-semibold underline-offset-4 hover:underline sm:justify-end"
            >
                <TypeBadge type={rate.poultry_type} />
                <span className="tabular-nums">
                    {t(':rate:poultry_type for :date:quantity', {
                        rate: formatTradeRate(rate.poultry_type, rate.rate),
                        poultry_type: rateSuffix(rate.poultry_type),
                        date: formatDayShort(rate.date),
                        quantity:
                            rate.quantity === null
                                ? ''
                                : ` · ${t(':quantity available', { quantity: formatNumber(rate.quantity) })}`,
                    })}
                </span>
            </Link>
        );
    }

    if (order) {
        return (
            <>
                <Link
                    href={ordersIndex.url({
                        query: { date: order.delivery_date },
                    })}
                    className="flex items-center gap-1.5 text-xs font-semibold underline underline-offset-4"
                >
                    <ClipboardList className="size-3.5" aria-hidden="true" />
                    {t('Order :number for :delivery_date', {
                        number: order.number,
                        delivery_date: formatDayShort(order.delivery_date),
                    })}
                </Link>
                {message.error && (
                    <span className="text-xs text-status-warning-text">
                        <span dir="auto">{message.error}</span>
                    </span>
                )}
            </>
        );
    }

    return message.error ? (
        <span dir="auto" className="text-xs text-muted-foreground">
            {message.error}
        </span>
    ) : null;
}

function MessageRow({ message }: { message: Message }) {
    const style = statusStyles[message.status];
    const known = message.vendor ?? message.customer;

    return (
        <li className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6 sm:px-6">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="font-bold">{senderName(message)}</span>
                    {(known || message.contact_name) && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                            <bdi dir="ltr">{message.from_display}</bdi>
                        </span>
                    )}
                    {message.kind === 'rate' && (
                        <Pill tone="info" icon={TrendingDown}>
                            {t('Rate')}
                        </Pill>
                    )}
                    {message.kind === 'order' && (
                        <Pill tone="info" icon={ClipboardList}>
                            {t('Order')}
                        </Pill>
                    )}
                    {message.source === 'test' && (
                        <Pill tone="muted" icon={FlaskConical}>
                            {t('Test')}
                        </Pill>
                    )}
                </p>
                <div className="mt-1.5">
                    <MessageBubble body={message.body} />
                </div>
            </div>
            <div className="flex flex-col gap-1.5 sm:max-w-64 sm:items-end sm:text-end">
                <Pill tone={style.tone} icon={style.icon}>
                    {style.label}
                </Pill>
                <Outcome message={message} />
                {message.resolved && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-status-good-text">
                        <Check className="size-3.5" aria-hidden="true" />
                        {t('Checked by a person')}
                    </span>
                )}
                {message.replied && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                        <Send className="size-3.5" aria-hidden="true" />
                        {t('Reply sent')}
                    </span>
                )}
                <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatDayShort(dayOf(message))},{' '}
                    {formatTime(message.received_at)}
                </span>
            </div>
        </li>
    );
}

function CopyField({
    label,
    value,
    hint,
}: {
    label: string;
    value: string;
    hint?: ReactNode;
}) {
    const [copied, copy] = useClipboard();

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            <Label>{label}</Label>
            <div className="flex gap-2">
                <code className="flex min-h-11 min-w-0 flex-1 items-center rounded-lg border bg-muted/50 px-3 py-2 font-mono text-[13px] break-all">
                    {value || (
                        <span className="text-muted-foreground">
                            {t('Not set')}
                        </span>
                    )}
                </code>
                <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11 rounded-lg"
                    disabled={!value}
                    onClick={() => copy(value)}
                    aria-label={t('Copy :label', { label })}
                >
                    {copied === value && value ? <Check /> : <Copy />}
                </Button>
            </div>
            {hint}
        </div>
    );
}

function StatusRow({
    ok,
    optional = false,
    title,
    text,
}: {
    ok: boolean;
    optional?: boolean;
    title: string;
    text: string;
}) {
    const Icon = ok ? BadgeCheck : optional ? HelpCircle : XCircle;

    return (
        <li className="flex gap-3">
            <Icon
                className={cn(
                    'mt-0.5 size-5 shrink-0',
                    ok
                        ? 'text-status-good-text'
                        : optional
                          ? 'text-muted-foreground'
                          : 'text-status-warning-text',
                )}
                aria-hidden="true"
            />
            <div>
                <p className="text-sm font-semibold">
                    {title}{' '}
                    <span
                        className={cn(
                            'ms-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase',
                            ok
                                ? 'bg-status-good/10 text-status-good-text'
                                : 'bg-muted text-muted-foreground',
                        )}
                    >
                        {ok ? t('On') : optional ? t('Optional') : t('Off')}
                    </span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
            </div>
        </li>
    );
}

type SenderKind = 'vendor' | 'customer' | 'other';

const EXAMPLES: Record<SenderKind, string> = {
    vendor: 'BROILER 20800 MAUND QTY 1500',
    customer: 'ORDER BROILER 5 MAUND',
    other: 'ORDER BROILER 5 MAUND',
};

const SENDER_HINTS: Record<SenderKind, string> = {
    vendor: t("A vendor's number: the message is read as a rate."),
    customer: t("A customer's number: the message is read as an order."),
    other: t(
        'A number the app does not know: only a message that says ORDER is saved, as a new customer.',
    ),
};

function TestMessageForm({
    vendors,
    customers,
}: {
    vendors: Contact[];
    customers: Contact[];
}) {
    // The select value is "vendor:<id>", "customer:<id>" or "other", because a
    // vendor and a customer may share one phone number.
    const [selected, setSelected] = useState<string>(
        vendors[0]
            ? `vendor:${vendors[0].id}`
            : customers[0]
              ? `customer:${customers[0].id}`
              : 'other',
    );
    const [customPhone, setCustomPhone] = useState('');

    const [group, id] = selected.split(':');
    const kind: SenderKind =
        group === 'vendor' || group === 'customer' ? group : 'other';
    const [message, setMessage] = useState(EXAMPLES[kind]);

    const phone =
        kind === 'other'
            ? customPhone
            : ((kind === 'vendor' ? vendors : customers).find(
                  (c) => String(c.id) === id,
              )?.phone ?? '');

    const choose = (value: string) => {
        const next = value.startsWith('vendor')
            ? 'vendor'
            : value.startsWith('customer')
              ? 'customer'
              : 'other';

        setSelected(value);

        // Swap the example, unless the person has typed their own text.
        if (Object.values(EXAMPLES).includes(message.trim())) {
            setMessage(EXAMPLES[next]);
        }
    };

    return (
        <Form
            {...WhatsAppController.test.form()}
            options={{ preserveScroll: true }}
            className="grid gap-4"
        >
            {({ processing, errors }) => (
                <>
                    <input type="hidden" name="phone" value={phone} />
                    <div className="grid gap-2">
                        <Label
                            htmlFor="test-from"
                            className="text-sm font-semibold"
                        >
                            {t('Who is it from?')}
                        </Label>
                        <Select value={selected} onValueChange={choose}>
                            <SelectTrigger
                                id="test-from"
                                className="h-12 w-full"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {vendors.length > 0 && (
                                    <SelectGroup>
                                        <SelectLabel>
                                            {t('Vendors')}
                                        </SelectLabel>
                                        {vendors.map((v) => (
                                            <SelectItem
                                                key={v.id}
                                                value={`vendor:${v.id}`}
                                            >
                                                {v.name}
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                )}
                                {customers.length > 0 && (
                                    <SelectGroup>
                                        <SelectLabel>
                                            {t('Customers')}
                                        </SelectLabel>
                                        {customers.map((c) => (
                                            <SelectItem
                                                key={c.id}
                                                value={`customer:${c.id}`}
                                            >
                                                {c.name}
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                )}
                                {vendors.length + customers.length > 0 && (
                                    <SelectSeparator />
                                )}
                                <SelectItem value="other">
                                    {t('Another number…')}
                                </SelectItem>
                            </SelectContent>
                        </Select>
                        {kind === 'other' && (
                            <Input
                                value={customPhone}
                                onChange={(e) => setCustomPhone(e.target.value)}
                                placeholder="0300 1234567"
                                inputMode="tel"
                                aria-label={t('Phone number')}
                                className="h-12"
                            />
                        )}
                        <p className="text-xs text-muted-foreground">
                            {SENDER_HINTS[kind]}
                        </p>
                        <InputError message={errors.phone} />
                    </div>
                    <div className="grid gap-2">
                        <Label
                            htmlFor="test-message"
                            className="text-sm font-semibold"
                        >
                            {t('Message')}
                        </Label>
                        <Textarea
                            id="test-message"
                            name="message"
                            rows={3}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            className="font-mono text-base"
                        />
                        <InputError message={errors.message} />
                    </div>
                    <Button
                        type="submit"
                        disabled={processing}
                        className="h-12 rounded-xl text-base font-bold"
                    >
                        {processing ? <Spinner /> : <Send />}
                        {t('Run test')}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                        {t(
                            'Works just like a real WhatsApp message. A rate shows up on Vendor rates, an order on Orders. No reply is sent.',
                        )}
                    </p>
                </>
            )}
        </Form>
    );
}

/*
| The key fields are not a login form. A password field next to a text field
| makes browsers fill in the saved email and password, so the secret fields are
| text fields that are only masked on screen, and password managers are told
| to stay away.
*/
const PLAIN_FIELD = {
    autoComplete: 'off',
    autoCorrect: 'off',
    autoCapitalize: 'off',
    spellCheck: false,
    dir: 'ltr',
    'data-1p-ignore': true,
    'data-lpignore': 'true',
    'data-form-type': 'other',
} as const;

const SECRET_FIELD = { ...PLAIN_FIELD, type: 'text' } as const;

const SECRET_CLASS =
    'h-12 font-mono [-webkit-text-security:disc] placeholder:[-webkit-text-security:none]';

/** The three values copied from Meta. The secret ones are never shown again. */
function KeysForm({ connection }: { connection: Connection }) {
    const saved = t('Saved. Leave empty to keep it.');

    return (
        <Form
            {...WhatsAppController.connect.form()}
            options={{ preserveScroll: true }}
            resetOnSuccess={['access_token', 'app_secret']}
            className="grid gap-4"
        >
            {({ processing, errors }) => (
                <>
                    <div className="grid gap-2">
                        <Label
                            htmlFor="phone_number_id"
                            className="text-sm font-semibold"
                        >
                            {t('Phone number ID')}
                        </Label>
                        <Input
                            // Remount when the saved ID changes (saved, or removed).
                            key={connection.phone_number_id}
                            id="phone_number_id"
                            name="phone_number_id"
                            defaultValue={connection.phone_number_id}
                            inputMode="numeric"
                            {...PLAIN_FIELD}
                            placeholder="123456789012345"
                            className="h-12 font-mono"
                        />
                        <InputError message={errors.phone_number_id} />
                    </div>
                    <div className="grid gap-2">
                        <Label
                            htmlFor="access_token"
                            className="text-sm font-semibold"
                        >
                            {t('Access token')}
                        </Label>
                        <Input
                            id="access_token"
                            name="access_token"
                            {...SECRET_FIELD}
                            placeholder={
                                connection.has_access_token ? saved : 'EAAG…'
                            }
                            className={SECRET_CLASS}
                        />
                        <InputError message={errors.access_token} />
                    </div>
                    <div className="grid gap-2">
                        <Label
                            htmlFor="app_secret"
                            className="text-sm font-semibold"
                        >
                            {t('App secret')}
                        </Label>
                        <Input
                            id="app_secret"
                            name="app_secret"
                            {...SECRET_FIELD}
                            placeholder={
                                connection.signature_check
                                    ? saved
                                    : t('From App settings → Basic')
                            }
                            className={SECRET_CLASS}
                        />
                        <InputError message={errors.app_secret} />
                    </div>
                    <Button
                        type="submit"
                        disabled={processing}
                        className="h-12 rounded-xl text-base font-bold"
                    >
                        {processing ? <Spinner /> : <KeyRound />}
                        {t('Save and check')}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                        {t(
                            'Kept private: the keys are stored encrypted on this site only and are never shown again.',
                        )}
                    </p>
                </>
            )}
        </Form>
    );
}

/**
 * How many of the month's free replies are used. The app stops replying
 * before Meta would charge, so WhatsApp never costs money.
 */
function ReplyUsage({ connection }: { connection: Connection }) {
    const {
        replies_sent: sent,
        reply_limit: limit,
        free_replies: free,
    } = connection;
    const full = sent >= limit;
    const percent = limit > 0 ? Math.min(100, (sent / limit) * 100) : 100;

    return (
        <div
            className={cn(
                'grid gap-2 rounded-2xl border-2 p-4',
                full
                    ? 'border-status-warning/40 bg-status-warning/[0.06]'
                    : 'border-border',
            )}
        >
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm font-semibold">
                <span>{t('Replies this month')}</span>
                <span className="tabular-nums">
                    {t(':sent of :limit', {
                        sent: formatNumber(sent),
                        limit: formatNumber(limit),
                    })}
                </span>
            </p>
            <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label={t('Replies this month')}
                aria-valuemin={0}
                aria-valuemax={limit}
                aria-valuenow={Math.min(sent, limit)}
            >
                <div
                    className={cn(
                        'h-full rounded-full',
                        full ? 'bg-status-warning' : 'bg-status-good',
                    )}
                    style={{ width: `${percent}%` }}
                />
            </div>
            <p className="text-xs text-muted-foreground">
                {full
                    ? t(
                          'The free replies of this month are used. Rates and orders are still saved; replies start again next month.',
                      )
                    : t(
                          'WhatsApp stays free: messages to you cost nothing, and Meta gives :free free replies a month. The app stops replying at :limit, so no bill can come.',
                          {
                              free: formatNumber(free),
                              limit: formatNumber(limit),
                          },
                      )}
            </p>
        </div>
    );
}

/** What Meta said about our number, and the buttons to ask or change it. */
function NumberCheck({ connection }: { connection: Connection }) {
    const { check } = connection;

    if (!connection.replies) {
        return null;
    }

    return (
        <div
            className={cn(
                'grid gap-3 rounded-2xl border-2 p-4',
                !check
                    ? 'border-border'
                    : check.ok && check.here
                      ? 'border-status-good/40 bg-status-good/[0.06]'
                      : 'border-status-warning/40 bg-status-warning/[0.06]',
            )}
        >
            {!check && (
                <p className="text-sm text-muted-foreground">
                    {t('Press Check to ask Meta whether the keys work.')}
                </p>
            )}
            {check && !check.ok && (
                <p className="flex items-start gap-2 text-sm font-semibold text-status-warning-text">
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span dir="auto">
                        {t('Meta said: :error', { error: check.error ?? '' })}
                    </span>
                </p>
            )}
            {check?.ok && (
                <>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <BadgeCheck
                            className="size-5 text-status-good-text"
                            aria-hidden="true"
                        />
                        <span className="font-bold">
                            <bdi dir="ltr">{check.number}</bdi>
                        </span>
                        {check.name && (
                            <span className="text-muted-foreground">
                                {check.name}
                            </span>
                        )}
                    </p>
                    {check.here ? (
                        <p className="text-sm font-semibold text-status-good-text">
                            {t(
                                'Meta sends the messages for this number to this site.',
                            )}
                        </p>
                    ) : (
                        <p className="text-sm font-semibold text-status-warning-text">
                            {check.sends_to
                                ? t(
                                      'Meta sends the messages for this number to another address:',
                                  )
                                : t(
                                      'Meta has no address to send the messages for this number to yet.',
                                  )}{' '}
                            {check.sends_to && (
                                <bdi
                                    dir="ltr"
                                    className="font-mono text-xs break-all"
                                >
                                    {check.sends_to}
                                </bdi>
                            )}
                        </p>
                    )}
                </>
            )}
            {check && (
                <p className="text-[11px] text-muted-foreground tabular-nums">
                    {t('Checked :date, :time', {
                        date: formatDayShort(check.checked_at.slice(0, 10)),
                        time: formatTime(check.checked_at),
                    })}
                </p>
            )}
            {connection.can_manage && (
                <div className="flex flex-wrap gap-2">
                    <PostButton
                        action={WhatsAppController.check.form()}
                        variant="outline"
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <RefreshCw />
                        {t('Check')}
                    </PostButton>
                    {check?.ok && !check.here && (
                        <PostButton
                            action={WhatsAppController.receiveHere.form()}
                            className="h-11 rounded-xl font-bold"
                        >
                            <PlugZap />
                            {t('Send its messages to this site')}
                        </PostButton>
                    )}
                </div>
            )}
        </div>
    );
}

const setupSteps = [
    t(
        'Go to [developers.facebook.com/apps], create an app of type **Business** and add the **WhatsApp** product.',
    ),
    t(
        'In **WhatsApp → API Setup**, note the **Phone number ID** and create an access token. For a token that does not expire, add a **System user** in Business Settings with the `whatsapp_business_messaging` and `whatsapp_business_management` permissions.',
    ),
    t('In **App settings → Basic**, copy the **App secret**.'),
    t(
        'Paste the three values into **Keys from Meta** on this page and press **Save and check**.',
    ),
    t(
        'In **WhatsApp → Configuration → Webhook**, paste the **Callback URL** and **Verify token** from this page and click **Verify and save**. Meta needs a public **https** address: on your own computer use a tunnel such as ngrok and use its URL + `/webhooks/whatsapp`.',
    ),
    t('Under **Webhook fields**, subscribe to **messages**.'),
    t(
        "A second site on the same Meta app (a test number for the dev site)? Save that number's keys on that site and press **Send its messages to this site** there.",
    ),
    t(
        'Ask vendors to send `BROILER 20800 MAUND` and customers to send `ORDER BROILER 5 MAUND`, each from the number saved for them in the app.',
    ),
];

export default function WhatsApp({
    webhook,
    connection,
    messages,
    review,
    customers,
    vendors,
}: Props) {
    return (
        <Page
            eyebrow={t('Setup')}
            title={t('WhatsApp')}
            description={t(
                'Vendors send their rates and customers send their orders on WhatsApp. The app reads each message and saves it for you.',
            )}
        >
            {review.length > 0 && (
                <Panel className="border-status-warning/60">
                    <PanelHeader
                        title={t('Needs your attention')}
                        description={t(
                            'The app could not be sure about these messages. Enter each one by hand, or ask the sender, then press Done.',
                        )}
                        action={
                            <Pill tone="warning" icon={AlertTriangle}>
                                {t(':count to check', { count: review.length })}
                            </Pill>
                        }
                    />
                    <ul className="grid gap-4 px-5 pt-5 pb-6 sm:px-6 xl:grid-cols-2">
                        {review.map((message) => (
                            <ReviewCard key={message.id} message={message} />
                        ))}
                    </ul>
                </Panel>
            )}

            <MessageTemplates />

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                <Panel className="xl:col-span-2">
                    <PanelHeader
                        title={t('Recent messages')}
                        description={t(
                            'Every message received, and what happened to it',
                        )}
                    />
                    {messages.length === 0 ? (
                        <EmptyState
                            icon={MessageCircle}
                            title={t('No messages yet')}
                            description={t(
                                'Messages show up here once WhatsApp is connected. You can try it now with the test box.',
                            )}
                            className="m-5 sm:m-6"
                        />
                    ) : (
                        <ul className="mt-4 divide-y border-t">
                            {messages.map((message) => (
                                <MessageRow
                                    key={message.id}
                                    message={message}
                                />
                            ))}
                        </ul>
                    )}
                </Panel>

                <Panel className="self-start">
                    <PanelHeader
                        title={t('Send a test message')}
                        description={t('Try a message without WhatsApp')}
                    />
                    <div className="px-5 pt-5 pb-6 sm:px-6">
                        <TestMessageForm
                            vendors={vendors}
                            customers={customers}
                        />
                    </div>
                </Panel>
            </div>

            <Panel>
                <PanelHeader
                    title={t('Connection')}
                    description={t('WhatsApp Cloud API (Meta) webhook')}
                />
                <div className="grid gap-6 px-5 pt-5 pb-6 sm:px-6 lg:grid-cols-2">
                    <ul className="grid content-start gap-4">
                        <StatusRow
                            ok={connection.verify_token !== ''}
                            title={t('Webhook')}
                            text={
                                connection.verify_token
                                    ? t(
                                          'Ready to be verified by Meta with the token shown here.',
                                      )
                                    : t('No verify token yet.')
                            }
                        />
                        <StatusRow
                            ok={connection.signature_check}
                            title={t('Signature check')}
                            text={
                                connection.signature_check
                                    ? t(
                                          'Only requests signed by Meta are accepted.',
                                      )
                                    : t(
                                          'Add the App secret so nobody else can post rates or orders to the webhook.',
                                      )
                            }
                        />
                        <StatusRow
                            ok={connection.replies}
                            optional
                            title={t('Replies')}
                            text={
                                connection.replies
                                    ? t(
                                          'Vendors and customers get a confirmation back on WhatsApp.',
                                      )
                                    : t(
                                          'Add the phone number ID and the access token to confirm rates and orders back to the sender.',
                                      )
                            }
                        />
                        <li>
                            <ReplyUsage connection={connection} />
                        </li>
                        <li>
                            <NumberCheck connection={connection} />
                        </li>
                    </ul>
                    <div className="grid content-start gap-4">
                        <CopyField
                            label={t('Callback URL')}
                            value={webhook.url}
                            hint={
                                webhook.via === 'ngrok' ? (
                                    <p className="text-xs text-status-good-text">
                                        {t(
                                            'Public address from your ngrok tunnel. Only the webhook is reachable through it.',
                                        )}
                                    </p>
                                ) : webhook.via === 'local' ? (
                                    <p className="text-xs text-status-warning-text">
                                        <RichText
                                            text={t(
                                                'Meta cannot reach this local address. Run `composer tunnel` and reload this page.',
                                            )}
                                        />
                                    </p>
                                ) : null
                            }
                        />
                        <CopyField
                            label={t('Verify token')}
                            value={connection.verify_token}
                        />
                    </div>
                </div>
            </Panel>

            <Panel>
                <PanelHeader
                    title={t('Setup guide')}
                    description={t(
                        'Connect your WhatsApp Business number (one-time)',
                    )}
                />
                <div className="grid gap-6 px-5 pt-5 pb-6 sm:px-6 lg:grid-cols-2">
                    <ol className="grid content-start gap-3">
                        {setupSteps.map((step, i) => (
                            <li
                                key={i}
                                className="flex gap-3 text-sm leading-relaxed text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-xs [&_code]:text-foreground"
                            >
                                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-orange/10 text-xs font-bold text-brand-orange">
                                    {i + 1}
                                </span>
                                <span>
                                    <RichText
                                        text={step}
                                        link={(label) => (
                                            <a
                                                href="https://developers.facebook.com/apps"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="font-semibold text-foreground underline underline-offset-4"
                                            >
                                                {label}
                                            </a>
                                        )}
                                    />
                                </span>
                            </li>
                        ))}
                    </ol>
                    <div className="grid content-start gap-3">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                            <KeyRound className="size-4 text-brand-orange" />
                            {t('Keys from Meta')}
                        </p>
                        {connection.can_manage ? (
                            <>
                                <KeysForm connection={connection} />
                                {(connection.replies ||
                                    connection.signature_check) && (
                                    <PostButton
                                        action={WhatsAppController.disconnect.form()}
                                        variant="ghost"
                                        className="h-10 justify-self-start rounded-xl text-xs font-semibold text-muted-foreground"
                                    >
                                        <XCircle />
                                        {t('Remove the saved keys')}
                                    </PostButton>
                                )}
                            </>
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                {t(
                                    'Only the owner can enter or change the keys.',
                                )}
                            </p>
                        )}
                    </div>
                </div>
            </Panel>
        </Page>
    );
}

WhatsApp.layout = {
    breadcrumbs: [{ title: t('WhatsApp'), href: whatsappIndex() }],
};
