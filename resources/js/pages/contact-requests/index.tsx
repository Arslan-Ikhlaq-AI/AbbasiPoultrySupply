import { Link } from '@inertiajs/react';
import {
    CheckCircle2,
    Inbox,
    MessageSquareText,
    RotateCcw,
    UserRound,
} from 'lucide-react';
import { useState } from 'react';
import ContactRequestController from '@/actions/App/Http/Controllers/ContactRequestController';
import {
    EmptyState,
    Page,
    Pill,
    PostButton,
    Segmented,
} from '@/components/app';
import { ContactLinks } from '@/components/customers/contact-links';
import { Panel } from '@/components/dashboard/panel';
import { formatDayShort, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { show as showCustomer } from '@/routes/customers';

type ContactRequest = {
    id: number;
    name: string;
    /** Digits only, with the country code. */
    phone: string;
    phone_display: string;
    topic: 'wholesale' | 'shop' | 'other';
    topic_label: string;
    message: string;
    /** The customer saved with the same number, if there is one. */
    customer: { id: number; name: string } | null;
    received_at: string;
    done_at: string | null;
    done_by: string | null;
};

/** "Thu 17 Dec, 3:20 pm" */
const when = (moment: string) =>
    `${formatDayShort(moment.slice(0, 10))}, ${formatTime(moment)}`;

function Message({ message }: { message: ContactRequest }) {
    const waiting = message.done_at === null;

    return (
        <li>
            <Panel
                className={cn(
                    'h-full gap-4 p-5 sm:p-6',
                    waiting && 'border-status-warning/50',
                )}
            >
                <div className="flex items-start gap-3.5">
                    <span
                        aria-hidden="true"
                        className={cn(
                            'grid size-12 shrink-0 place-items-center rounded-full text-lg font-bold',
                            waiting
                                ? 'bg-status-warning/15 text-status-warning-text'
                                : 'bg-muted text-muted-foreground',
                        )}
                    >
                        {message.name.trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-bold" dir="auto">
                            {message.name}
                        </p>
                        <p className="text-sm text-muted-foreground tabular-nums">
                            <bdi dir="ltr">{message.phone_display}</bdi>
                        </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {when(message.received_at)}
                    </span>
                </div>

                <div className="flex flex-wrap gap-2">
                    <Pill tone="info" icon={MessageSquareText}>
                        {t(message.topic_label)}
                    </Pill>
                    {message.customer && (
                        <Link
                            href={showCustomer(message.customer.id)}
                            className="rounded-full focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            <Pill tone="muted" icon={UserRound}>
                                {t('Customer: :name', {
                                    name: message.customer.name,
                                })}
                            </Pill>
                        </Link>
                    )}
                </div>

                <p
                    dir="auto"
                    className="rounded-2xl bg-muted/60 px-4 py-3.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap"
                >
                    {message.message}
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-2">
                    <ContactLinks
                        phone={message.phone}
                        name={message.name}
                        labels
                    />
                    {waiting ? (
                        <PostButton
                            action={ContactRequestController.done.form(
                                message.id,
                            )}
                            className="ms-auto h-11 rounded-xl bg-status-good px-5 font-bold text-white hover:bg-status-good/90"
                        >
                            <CheckCircle2 />
                            {t('Done')}
                        </PostButton>
                    ) : (
                        <PostButton
                            action={ContactRequestController.reopen.form(
                                message.id,
                            )}
                            variant="ghost"
                            className="ms-auto h-11 rounded-xl"
                        >
                            <RotateCcw />
                            {t('Not done yet')}
                        </PostButton>
                    )}
                </div>

                {message.done_at && (
                    <p className="text-xs text-muted-foreground">
                        {message.done_by
                            ? t('Done by :name, :when', {
                                  name: message.done_by,
                                  when: when(message.done_at),
                              })
                            : t('Done :when', { when: when(message.done_at) })}
                    </p>
                )}
            </Panel>
        </li>
    );
}

export default function ContactRequests({
    waiting,
    done,
}: {
    waiting: ContactRequest[];
    done: ContactRequest[];
}) {
    const [view, setView] = useState<'waiting' | 'done'>('waiting');
    const shown = view === 'waiting' ? waiting : done;

    return (
        <Page
            title={t('Website messages')}
            description={t(
                'What people wrote on the contact page of the website. Call or message them, then press Done.',
            )}
            actions={
                <Segmented
                    label={t('Show')}
                    value={view}
                    onChange={setView}
                    options={[
                        {
                            value: 'waiting',
                            label: t('To answer'),
                            count: waiting.length,
                        },
                        { value: 'done', label: t('Done') },
                    ]}
                />
            }
        >
            {shown.length > 0 ? (
                <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {shown.map((message) => (
                        <Message key={message.id} message={message} />
                    ))}
                </ul>
            ) : (
                <EmptyState
                    icon={Inbox}
                    title={
                        view === 'waiting'
                            ? t('No messages to answer')
                            : t('Nothing here yet')
                    }
                    description={
                        view === 'waiting'
                            ? t(
                                  'New messages from the website show up here by themselves.',
                              )
                            : t('Messages you have answered are kept here.')
                    }
                />
            )}
        </Page>
    );
}
