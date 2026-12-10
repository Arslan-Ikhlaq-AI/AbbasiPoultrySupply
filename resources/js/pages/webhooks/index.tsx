import type { LucideIcon } from 'lucide-react';
import {
    Ban,
    Check,
    CheckCircle2,
    ChevronDown,
    Clock,
    Copy,
    Eye,
    EyeOff,
    KeyRound,
    Pencil,
    Plus,
    Repeat2,
    RotateCcw,
    Send,
    Trash2,
    Webhook,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import WebhookController from '@/actions/App/Http/Controllers/WebhookController';
import {
    EmptyState,
    Field,
    FormDialog,
    Page,
    Pill,
    PostButton,
} from '@/components/app';
import type { Tone } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { RichText } from '@/components/rich-text';
import { ActiveToggle } from '@/components/setup/active-toggle';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useClipboard } from '@/hooks/use-clipboard';
import { formatDayShort, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as webhooksIndex } from '@/routes/webhooks';

type Endpoint = {
    id: number;
    name: string;
    url: string;
    secret: string;
    /** Empty = every event. */
    events: string[];
    is_active: boolean;
    deliveries_count: number;
};

type DeliveryStatus = 'pending' | 'delivered' | 'failed';

type Delivery = {
    id: number;
    endpoint: string;
    event: string;
    status: DeliveryStatus;
    attempts: number;
    response_status: number | null;
    response_body: string | null;
    created_at: string | null;
};

type EventOption = { value: string; label: string };

type Props = {
    endpoints: Endpoint[];
    deliveries: Delivery[];
    events: EventOption[];
};

/** Same as DeliverWebhook::MAX_ATTEMPTS on the server. */
const MAX_ATTEMPTS = 5;

const TEST_EVENT = 'webhook.test';

const EXAMPLE_BODY = `{
  "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "event": "order.created",
  "created_at": "2026-12-02T10:42:00+05:00",
  "data": { … }
}`;

const deliveryStatus: Record<
    DeliveryStatus,
    { tone: Tone; icon: LucideIcon; label: string }
> = {
    delivered: { tone: 'good', icon: CheckCircle2, label: t('Delivered') },
    pending: { tone: 'warning', icon: Clock, label: t('Will retry') },
    failed: { tone: 'critical', icon: XCircle, label: t('Failed') },
};

export default function Webhooks({ endpoints, deliveries, events }: Props) {
    const [form, setForm] = useState<{
        open: boolean;
        endpoint: Endpoint | null;
    }>({ open: false, endpoint: null });
    const [deleting, setDeleting] = useState<Endpoint | null>(null);

    const editing = form.endpoint;
    const eventLabel = (value: string) =>
        value === TEST_EVENT
            ? t('Test event')
            : t(events.find((e) => e.value === value)?.label ?? value);

    return (
        <Page
            eyebrow={t('Setup')}
            title={t('Webhooks')}
            description={t(
                "For the technical person. The app tells other systems when something happens, for example so the mobile app's server can send push notifications.",
            )}
            actions={
                <Button
                    onClick={() => setForm({ open: true, endpoint: null })}
                    className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                >
                    <Plus />
                    {t('Add address')}
                </Button>
            }
        >
            {/* How it works */}
            <Panel>
                <PanelHeader
                    title={t('How it works')}
                    description={t(
                        'When something happens, the app sends a POST request with JSON to every active address below.',
                    )}
                />
                <div className="grid gap-4 px-5 pt-5 pb-6 sm:px-6 lg:grid-cols-3">
                    <div className="grid content-start gap-2">
                        <p className="text-sm font-semibold">{t('Body')}</p>
                        <pre className="overflow-x-auto rounded-xl bg-brand-navy-deep p-3 font-mono text-xs leading-relaxed text-white/90 dark:bg-black/40">
                            {EXAMPLE_BODY}
                        </pre>
                    </div>
                    <div className="grid content-start gap-2">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                            <KeyRound
                                className="size-4 text-brand-orange"
                                aria-hidden="true"
                            />
                            {t('Signature header')}
                        </p>
                        <pre className="overflow-x-auto rounded-xl bg-brand-navy-deep p-3 font-mono text-xs leading-relaxed text-white/90 dark:bg-black/40">
                            X-Abbasi-Signature: sha256=&lt;hmac&gt;
                        </pre>
                        <p className="text-xs text-muted-foreground">
                            <RichText
                                text={t(
                                    "The HMAC-SHA256 of the raw body, made with that address's secret. Check it before trusting a request. `X-Abbasi-Event` and `X-Abbasi-Delivery` (the event id) are sent too.",
                                )}
                            />
                        </p>
                    </div>
                    <div className="grid content-start gap-2">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                            <Repeat2
                                className="size-4 text-brand-orange"
                                aria-hidden="true"
                            />
                            {t('Retries')}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {t(
                                'Answer with a 2xx status within 10 seconds. Anything else is tried again, up to :max_attempts attempts in total, with a longer wait each time.',
                                { max_attempts: MAX_ATTEMPTS },
                            )}
                        </p>
                    </div>
                </div>
            </Panel>

            {/* Addresses */}
            <Panel>
                <PanelHeader
                    title={t('Addresses')}
                    description={t('Where the events are sent')}
                />
                {endpoints.length === 0 ? (
                    <EmptyState
                        icon={Webhook}
                        title={t('No addresses yet')}
                        description={t(
                            'Press "Add address" and enter the URL that should receive the events.',
                        )}
                        className="m-5 sm:m-6"
                    />
                ) : (
                    <ul className="mt-4 divide-y border-t">
                        {endpoints.map((endpoint) => (
                            <EndpointRow
                                key={endpoint.id}
                                endpoint={endpoint}
                                eventLabel={eventLabel}
                                onEdit={() => setForm({ open: true, endpoint })}
                                onDelete={() => setDeleting(endpoint)}
                            />
                        ))}
                    </ul>
                )}
            </Panel>

            {/* Log */}
            <Panel>
                <PanelHeader
                    title={t('Delivery log')}
                    description={t('The latest 50 events sent, newest first')}
                />
                {deliveries.length === 0 ? (
                    <EmptyState
                        icon={Send}
                        title={t('Nothing sent yet')}
                        description={
                            endpoints.length === 0
                                ? t('Add an address first.')
                                : t(
                                      'Press "Send test" on an address to try it.',
                                  )
                        }
                        className="m-5 sm:m-6"
                    />
                ) : (
                    <ul className="mt-4 divide-y border-t">
                        {deliveries.map((delivery) => (
                            <DeliveryRow
                                key={delivery.id}
                                delivery={delivery}
                                eventLabel={eventLabel}
                            />
                        ))}
                    </ul>
                )}
            </Panel>

            <FormDialog
                open={form.open}
                onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
                title={
                    editing
                        ? t('Change :name', { name: editing.name })
                        : t('Add an address')
                }
                description={
                    editing
                        ? t('The secret stays the same.')
                        : t(
                              'A secret for the signature is made for you when you save.',
                          )
                }
                action={
                    editing
                        ? WebhookController.update.form(editing.id)
                        : WebhookController.store.form()
                }
                submitLabel={editing ? t('Save changes') : t('Add address')}
                formKey={editing?.id ?? 'new'}
                wide
            >
                {(errors) => (
                    <EndpointFields
                        endpoint={editing}
                        events={events}
                        errors={errors}
                    />
                )}
            </FormDialog>

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('Delete this address?')}
                description={
                    deleting
                        ? t(
                              'Nothing will be sent to ":name" any more, and its log is removed.',
                              { name: deleting.name },
                          )
                        : ''
                }
                action={
                    deleting
                        ? WebhookController.destroy.form(deleting.id)
                        : null
                }
                submitLabel={t('Delete')}
                destructive
            />
        </Page>
    );
}

function SecretField({ secret }: { secret: string }) {
    const [shown, setShown] = useState(false);
    const [copied, copy] = useClipboard();

    return (
        <div className="flex max-w-xl items-center gap-2">
            <code className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 font-mono text-[13px] break-all">
                <KeyRound
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                />
                {shown ? secret : `${secret.slice(0, 6)}${'•'.repeat(16)}`}
            </code>
            <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0 rounded-lg"
                onClick={() => setShown((s) => !s)}
                aria-label={shown ? t('Hide secret') : t('Show secret')}
            >
                {shown ? <EyeOff /> : <Eye />}
            </Button>
            <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0 rounded-lg"
                onClick={() => copy(secret)}
                aria-label={t('Copy secret')}
            >
                {copied === secret ? <Check /> : <Copy />}
            </Button>
        </div>
    );
}

function EndpointRow({
    endpoint,
    eventLabel,
    onEdit,
    onDelete,
}: {
    endpoint: Endpoint;
    eventLabel: (value: string) => string;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <li
            className={cn(
                'grid gap-3 px-5 py-5 sm:px-6',
                !endpoint.is_active && 'bg-muted/40',
            )}
        >
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2 text-base font-bold">
                        {endpoint.name}
                        {endpoint.is_active ? (
                            <Pill tone="good" icon={CheckCircle2}>
                                {t('Active')}
                            </Pill>
                        ) : (
                            <Pill tone="muted" icon={Ban}>
                                {t('Switched off')}
                            </Pill>
                        )}
                    </p>
                    <p className="mt-1 font-mono text-[13px] break-all text-muted-foreground">
                        {endpoint.url}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <PostButton
                        action={WebhookController.test.form(endpoint.id)}
                        className="h-11 rounded-xl font-semibold"
                    >
                        <Send />
                        {t('Send test')}
                    </PostButton>
                    <Button
                        variant="outline"
                        onClick={onEdit}
                        className="h-11 rounded-xl font-semibold"
                        aria-label={t('Change :name', { name: endpoint.name })}
                    >
                        <Pencil />
                        {t('Change')}
                    </Button>
                    <Button
                        variant="outline"
                        size="icon"
                        onClick={onDelete}
                        className="size-11 rounded-xl text-destructive hover:text-destructive"
                        aria-label={t('Delete :name', { name: endpoint.name })}
                    >
                        <Trash2 />
                    </Button>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-xs font-semibold text-muted-foreground">
                    {t('Gets:')}
                </span>
                {endpoint.events.length === 0 ? (
                    <Pill tone="info" icon={Webhook}>
                        {t('All events')}
                    </Pill>
                ) : (
                    endpoint.events.map((event) => (
                        <span
                            key={event}
                            title={event}
                            className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                        >
                            {eventLabel(event)}
                        </span>
                    ))
                )}
                <span className="ms-auto text-xs text-muted-foreground tabular-nums">
                    {t(':deliveries_count sent so far', {
                        deliveries_count: endpoint.deliveries_count,
                    })}
                </span>
            </div>

            <div className="grid gap-1.5">
                <span className="text-xs font-semibold text-muted-foreground">
                    {t('Secret')}
                </span>
                <SecretField secret={endpoint.secret} />
            </div>
        </li>
    );
}

function DeliveryRow({
    delivery,
    eventLabel,
}: {
    delivery: Delivery;
    eventLabel: (value: string) => string;
}) {
    const [open, setOpen] = useState(false);
    const status = deliveryStatus[delivery.status];
    const hasBody = (delivery.response_body ?? '') !== '';

    return (
        <li className="px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-56">
                    <p className="text-sm font-bold">
                        {eventLabel(delivery.event)}
                    </p>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        <code className="font-mono">{delivery.event}</code>
                        <span>
                            {t('to :endpoint', { endpoint: delivery.endpoint })}
                        </span>
                    </p>
                </div>

                <div className="flex basis-40 flex-col items-start gap-1">
                    <Pill tone={status.tone} icon={status.icon}>
                        {status.label}
                    </Pill>
                    <span className="text-xs text-muted-foreground tabular-nums">
                        {t(':attempts of :max_attempts tries · :value', {
                            attempts: delivery.attempts,
                            max_attempts: MAX_ATTEMPTS,
                            value:
                                delivery.response_status !== null
                                    ? `HTTP ${delivery.response_status}`
                                    : delivery.attempts > 0
                                      ? t('no answer')
                                      : t('not tried yet'),
                        })}
                    </span>
                </div>

                <span className="basis-28 text-xs text-muted-foreground tabular-nums">
                    {delivery.created_at
                        ? `${formatDayShort(delivery.created_at.slice(0, 10))}, ${formatTime(delivery.created_at)}`
                        : ''}
                </span>

                <div className="ms-auto flex flex-wrap items-center gap-2">
                    {hasBody && (
                        <Button
                            variant="ghost"
                            onClick={() => setOpen((o) => !o)}
                            aria-expanded={open}
                            className="h-11 rounded-xl font-semibold"
                        >
                            <ChevronDown
                                className={cn(
                                    'transition-transform',
                                    open && 'rotate-180',
                                )}
                            />
                            {open ? t('Hide reply') : t('Show reply')}
                        </Button>
                    )}
                    {delivery.status !== 'delivered' && (
                        <PostButton
                            action={WebhookController.retry.form(delivery.id)}
                            variant="outline"
                            className="h-11 rounded-xl font-semibold"
                        >
                            <RotateCcw />
                            {t('Try again')}
                        </PostButton>
                    )}
                </div>
            </div>

            {open && hasBody && (
                <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-muted p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
                    {delivery.response_body}
                </pre>
            )}
        </li>
    );
}

function EndpointFields({
    endpoint,
    events,
    errors,
}: {
    endpoint: Endpoint | null;
    events: EventOption[];
    errors: Record<string, string>;
}) {
    const [ticked, setTicked] = useState<string[]>(endpoint?.events ?? []);

    const toggle = (value: string, on: boolean) =>
        setTicked((list) =>
            on ? [...list, value] : list.filter((v) => v !== value),
        );

    const eventsError =
        errors.events ??
        Object.entries(errors).find(([key]) => key.startsWith('events.'))?.[1];

    return (
        <>
            <Field label={t('Name')} htmlFor="webhook-name" error={errors.name}>
                <Input
                    id="webhook-name"
                    name="name"
                    required
                    autoFocus={!endpoint}
                    defaultValue={endpoint?.name ?? ''}
                    placeholder={t('e.g. Mobile app server')}
                    autoComplete="off"
                    className="h-12"
                />
            </Field>

            <Field
                label={t('Address (URL)')}
                htmlFor="webhook-url"
                hint={t('Must start with http:// or https://')}
                error={errors.url}
            >
                <Input
                    id="webhook-url"
                    name="url"
                    type="url"
                    inputMode="url"
                    required
                    maxLength={2000}
                    defaultValue={endpoint?.url ?? ''}
                    placeholder="https://example.com/hooks/abbasi"
                    autoComplete="off"
                    className="h-12 font-mono text-sm"
                />
            </Field>

            <Field
                label={t('Which events?')}
                hint={
                    ticked.length === 0
                        ? t('Nothing ticked: this address gets every event.')
                        : t(':count ticked: this address gets only these.', {
                              count: ticked.length,
                          })
                }
                error={eventsError}
            >
                {/* No box ticked means "all events": send an empty value so an
                    edit can clear a list that was saved before. */}
                {ticked.length === 0 ? (
                    <input type="hidden" name="events" value="" />
                ) : (
                    ticked.map((value) => (
                        <input
                            key={value}
                            type="hidden"
                            name="events[]"
                            value={value}
                        />
                    ))
                )}
                <div className="grid grid-cols-1 gap-1 rounded-xl border p-2 sm:grid-cols-2">
                    {events.map((event) => (
                        <label
                            key={event.value}
                            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium hover:bg-muted"
                        >
                            <Checkbox
                                checked={ticked.includes(event.value)}
                                onCheckedChange={(checked) =>
                                    toggle(event.value, checked === true)
                                }
                                className="size-5"
                            />
                            {t(event.label)}
                        </label>
                    ))}
                </div>
                {ticked.length > 0 && (
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setTicked([])}
                        className="h-10 justify-self-start rounded-lg font-semibold"
                    >
                        <RotateCcw />
                        {t('Clear, send all events')}
                    </Button>
                )}
            </Field>

            <ActiveToggle
                defaultChecked={endpoint?.is_active ?? true}
                label={t('Active')}
                hint={t(
                    'Untick to stop sending to this address without deleting it.',
                )}
            />
        </>
    );
}

Webhooks.layout = {
    breadcrumbs: [{ title: t('Webhooks'), href: webhooksIndex() }],
};
