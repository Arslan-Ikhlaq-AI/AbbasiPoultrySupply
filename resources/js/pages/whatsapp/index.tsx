import { Form, Head } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    BadgeCheck,
    Check,
    CircleSlash,
    Copy,
    FlaskConical,
    HelpCircle,
    MessageCircle,
    Send,
    ShieldCheck,
    UserX,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import WhatsAppController from '@/actions/App/Http/Controllers/WhatsAppController';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import InputError from '@/components/input-error';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useClipboard } from '@/hooks/use-clipboard';
import {
    formatDayShort,
    formatNumber,
    formatRate,
    formatTime,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { index as whatsappIndex } from '@/routes/whatsapp';
import type {
    WhatsAppMessage,
    WhatsAppMessageStatus,
} from '@/types/purchasing';

type Props = {
    webhook: { url: string; via: 'ngrok' | 'local' | 'public' };
    connection: {
        verify_token: string;
        signature_check: boolean;
        replies: boolean;
    };
    messages: WhatsAppMessage[];
    vendors: { id: number; name: string; phone: string }[];
};

const statusStyles: Record<
    WhatsAppMessageStatus,
    { label: string; icon: LucideIcon; className: string }
> = {
    saved: {
        label: 'Rate saved',
        icon: BadgeCheck,
        className: 'bg-status-good/10 text-status-good-text',
    },
    invalid_format: {
        label: "Couldn't read",
        icon: AlertTriangle,
        className: 'bg-status-warning/15 text-status-warning-text',
    },
    unknown_vendor: {
        label: 'Unknown number',
        icon: UserX,
        className: 'bg-muted text-muted-foreground',
    },
    inactive_vendor: {
        label: 'Inactive vendor',
        icon: CircleSlash,
        className: 'bg-muted text-muted-foreground',
    },
    unsupported: {
        label: 'Not text',
        icon: HelpCircle,
        className: 'bg-muted text-muted-foreground',
    },
};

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
                <code className="flex min-h-10 min-w-0 flex-1 items-center rounded-lg border bg-muted/50 px-3 py-2 font-mono text-[13px] break-all">
                    {value || (
                        <span className="text-muted-foreground">Not set</span>
                    )}
                </code>
                <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-10 rounded-lg"
                    disabled={!value}
                    onClick={() => copy(value)}
                    aria-label={`Copy ${label}`}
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
                            'ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase',
                            ok
                                ? 'bg-status-good/10 text-status-good-text'
                                : 'bg-muted text-muted-foreground',
                        )}
                    >
                        {ok ? 'On' : optional ? 'Optional' : 'Off'}
                    </span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
            </div>
        </li>
    );
}

function TestMessageForm({ vendors }: { vendors: Props['vendors'] }) {
    const [selected, setSelected] = useState<string>(
        vendors[0]?.phone ?? 'other',
    );
    const [customPhone, setCustomPhone] = useState('');
    const phone = selected === 'other' ? customPhone : selected;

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
                        <Label htmlFor="test-from">From</Label>
                        <Select value={selected} onValueChange={setSelected}>
                            <SelectTrigger id="test-from" className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {vendors.map((v) => (
                                    <SelectItem key={v.id} value={v.phone}>
                                        {v.name}
                                    </SelectItem>
                                ))}
                                <SelectItem value="other">
                                    Another number…
                                </SelectItem>
                            </SelectContent>
                        </Select>
                        {selected === 'other' && (
                            <Input
                                value={customPhone}
                                onChange={(e) => setCustomPhone(e.target.value)}
                                placeholder="0300 1234567"
                                inputMode="tel"
                                aria-label="Phone number"
                            />
                        )}
                        <InputError message={errors.phone} />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="test-message">Message</Label>
                        <Textarea
                            id="test-message"
                            name="message"
                            rows={3}
                            defaultValue="RATE 520 QTY 1500"
                            className="font-mono"
                        />
                        <InputError message={errors.message} />
                    </div>
                    <Button type="submit" disabled={processing}>
                        {processing ? <Spinner /> : <Send />}
                        Run test
                    </Button>
                    <p className="text-xs text-muted-foreground">
                        Runs the message through the same steps as a real
                        WhatsApp message. A saved rate appears on the Daily
                        rates page. No reply is sent.
                    </p>
                </>
            )}
        </Form>
    );
}

const setupSteps = [
    <>
        Go to{' '}
        <a
            href="https://developers.facebook.com/apps"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-foreground underline underline-offset-4"
        >
            developers.facebook.com/apps
        </a>
        , create an app of type <b>Business</b> and add the <b>WhatsApp</b>{' '}
        product.
    </>,
    <>
        In <b>WhatsApp → API Setup</b>, note the <b>Phone number ID</b> and
        create an access token. For a token that does not expire, add a{' '}
        <b>System user</b> in Business Settings with the{' '}
        <code>whatsapp_business_messaging</code> permission.
    </>,
    <>
        In <b>App settings → Basic</b>, copy the <b>App secret</b>.
    </>,
    <>
        Put the values in the app&apos;s <code>.env</code> file (below), then
        run <code>php artisan config:clear</code>.
    </>,
    <>
        In <b>WhatsApp → Configuration → Webhook</b>, paste the{' '}
        <b>Callback URL</b> and <b>Verify token</b> from this page and click{' '}
        <b>Verify and save</b>. Meta needs a public <b>https</b> address: on
        your own computer use a tunnel such as ngrok and use its URL +{' '}
        <code>/webhooks/whatsapp</code>.
    </>,
    <>
        Under <b>Webhook fields</b>, subscribe to <b>messages</b>.
    </>,
    <>
        Ask vendors to send <code>RATE 520</code> from the number saved on the
        Vendors page.
    </>,
];

export default function WhatsApp({
    webhook,
    connection,
    messages,
    vendors,
}: Props) {
    return (
        <>
            <Head title="WhatsApp" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
                <PageHeader
                    eyebrow="Integrations"
                    title="WhatsApp rates"
                    description="Vendors can send their daily rate on WhatsApp. Messages from a registered vendor's number in the format below are saved as that day's rate automatically."
                />

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                    <Panel className="xl:col-span-2">
                        <PanelHeader
                            title="Connection"
                            description="WhatsApp Cloud API (Meta) webhook"
                        />
                        <div className="grid gap-6 px-5 pt-5 pb-6 sm:px-6 lg:grid-cols-2">
                            <ul className="grid content-start gap-4">
                                <StatusRow
                                    ok={connection.verify_token !== ''}
                                    title="Webhook"
                                    text={
                                        connection.verify_token
                                            ? 'Ready to be verified by Meta with the token shown here.'
                                            : 'Set WHATSAPP_VERIFY_TOKEN in .env.'
                                    }
                                />
                                <StatusRow
                                    ok={connection.signature_check}
                                    title="Signature check"
                                    text={
                                        connection.signature_check
                                            ? 'Only requests signed by Meta are accepted.'
                                            : 'Set WHATSAPP_APP_SECRET so nobody else can post rates to the webhook.'
                                    }
                                />
                                <StatusRow
                                    ok={connection.replies}
                                    optional
                                    title="Replies to vendors"
                                    text={
                                        connection.replies
                                            ? 'Vendors get a "Rate saved" confirmation.'
                                            : 'Add WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID to confirm rates back to vendors.'
                                    }
                                />
                            </ul>
                            <div className="grid content-start gap-4">
                                <CopyField
                                    label="Callback URL"
                                    value={webhook.url}
                                    hint={
                                        webhook.via === 'ngrok' ? (
                                            <p className="text-xs text-status-good-text">
                                                Public address from your ngrok
                                                tunnel. Only the webhook is
                                                reachable through it.
                                            </p>
                                        ) : webhook.via === 'local' ? (
                                            <p className="text-xs text-status-warning-text">
                                                Meta cannot reach this local
                                                address. Run{' '}
                                                <code>composer tunnel</code> and
                                                reload this page.
                                            </p>
                                        ) : null
                                    }
                                />
                                <CopyField
                                    label="Verify token"
                                    value={connection.verify_token}
                                />
                            </div>
                        </div>
                    </Panel>

                    <Panel>
                        <PanelHeader
                            title="Message format"
                            description="What vendors should send"
                        />
                        <div className="grid gap-4 px-5 pt-5 pb-6 sm:px-6">
                            <div className="grid gap-2">
                                {[
                                    ['RATE 520', 'Rate only'],
                                    [
                                        'RATE 518.50 QTY 1500',
                                        'With birds available',
                                    ],
                                    [
                                        'RATE 520 NOTE ready after 4pm',
                                        'With a note',
                                    ],
                                ].map(([example, hint]) => (
                                    <div
                                        key={example}
                                        className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg bg-brand-navy px-3 py-2.5 dark:bg-secondary"
                                    >
                                        <code className="font-mono text-sm font-bold whitespace-nowrap text-white">
                                            {example}
                                        </code>
                                        <span className="text-[11px] text-white/60">
                                            {hint}
                                        </span>
                                    </div>
                                ))}
                            </div>
                            <ul className="grid gap-1.5 text-xs text-muted-foreground">
                                <li>
                                    • Rate is Rs per kg. Capitals, spaces,{' '}
                                    <code>Rs</code> and <code>:</code> are all
                                    fine, and so is the Urdu word{' '}
                                    <span lang="ur">ریٹ</span>.
                                </li>
                                <li>
                                    • Must come from the phone number saved for
                                    that vendor.
                                </li>
                                <li>
                                    • A second message on the same day replaces
                                    the first.
                                </li>
                            </ul>
                        </div>
                    </Panel>
                </div>

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                    <Panel className="xl:col-span-2">
                        <PanelHeader
                            title="Recent messages"
                            description="Every message received, and what happened to it"
                        />
                        {messages.length === 0 ? (
                            <div className="m-5 flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center sm:m-6">
                                <MessageCircle className="size-8 text-muted-foreground" />
                                <p className="mt-3 font-semibold">
                                    No messages yet
                                </p>
                                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                    Messages will show up here once the webhook
                                    is connected. You can try it now with the
                                    test box.
                                </p>
                            </div>
                        ) : (
                            <ul className="mt-4 divide-y border-t">
                                {messages.map((m) => {
                                    const style = statusStyles[m.status];
                                    const Icon = style.icon;

                                    return (
                                        <li
                                            key={m.id}
                                            className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6 sm:px-6"
                                        >
                                            <div className="min-w-0">
                                                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                                    <span className="font-semibold">
                                                        {m.vendor?.name ??
                                                            m.contact_name ??
                                                            m.from_display}
                                                    </span>
                                                    {(m.vendor ||
                                                        m.contact_name) && (
                                                        <span className="text-xs text-muted-foreground tabular-nums">
                                                            {m.from_display}
                                                        </span>
                                                    )}
                                                    {m.source === 'test' && (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                                                            <FlaskConical className="size-3" />
                                                            Test
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-1.5 inline-block max-w-full rounded-lg rounded-tl-sm bg-muted px-3 py-1.5 font-mono text-[13px] break-words whitespace-pre-wrap">
                                                    {m.body ?? '(no text)'}
                                                </p>
                                            </div>
                                            <div className="flex flex-col gap-1 sm:items-end sm:text-right">
                                                <span
                                                    className={cn(
                                                        'inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
                                                        style.className,
                                                    )}
                                                >
                                                    <Icon className="size-3.5" />
                                                    {style.label}
                                                </span>
                                                <span className="text-xs text-muted-foreground">
                                                    {m.rate
                                                        ? `${formatRate(m.rate.rate)}/kg for ${formatDayShort(m.rate.date)}${m.rate.quantity ? ` · ${formatNumber(m.rate.quantity)} birds` : ''}`
                                                        : m.error}
                                                </span>
                                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                                    {formatDayShort(
                                                        m.received_at.slice(
                                                            0,
                                                            10,
                                                        ),
                                                    )}
                                                    ,{' '}
                                                    {formatTime(m.received_at)}
                                                </span>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Panel>

                    <Panel>
                        <PanelHeader
                            title="Send a test message"
                            description="Try the format without WhatsApp"
                        />
                        <div className="px-5 pt-5 pb-6 sm:px-6">
                            <TestMessageForm vendors={vendors} />
                        </div>
                    </Panel>
                </div>

                <Panel>
                    <PanelHeader
                        title="Setup guide"
                        description="Connect your WhatsApp Business number (one-time)"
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
                                    <span>{step}</span>
                                </li>
                            ))}
                        </ol>
                        <div className="grid content-start gap-2">
                            <p className="flex items-center gap-2 text-sm font-semibold">
                                <ShieldCheck className="size-4 text-brand-orange" />
                                .env settings
                            </p>
                            <pre className="overflow-x-auto rounded-xl bg-brand-navy-deep p-4 font-mono text-[12.5px] leading-relaxed text-white/90 dark:bg-black/40">
                                {[
                                    `WHATSAPP_VERIFY_TOKEN=${connection.verify_token || 'any-random-text'}`,
                                    'WHATSAPP_APP_SECRET=your-meta-app-secret',
                                    'WHATSAPP_ACCESS_TOKEN=your-access-token',
                                    'WHATSAPP_PHONE_NUMBER_ID=your-phone-number-id',
                                ].join('\n')}
                            </pre>
                            <p className="text-xs text-muted-foreground">
                                Keep these private. They are only stored in the
                                .env file on your server.
                            </p>
                        </div>
                    </div>
                </Panel>
            </div>
        </>
    );
}

WhatsApp.layout = {
    breadcrumbs: [{ title: 'WhatsApp', href: whatsappIndex() }],
};
