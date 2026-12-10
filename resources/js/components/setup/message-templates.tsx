import type { LucideIcon } from 'lucide-react';
import { Store, UserPlus, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { TypeBadge } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { RichText } from '@/components/rich-text';
import {
    RATE_MESSAGE,
    RATE_MESSAGE_LINES,
} from '@/components/purchasing/contact-buttons';
import { CopyBox } from '@/components/setup/copy-box';
import { useClipboard } from '@/hooks/use-clipboard';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';

type Template = {
    type: PoultryType;
    /** One line saying what the message means. */
    explain: string;
    /** The text to send. Two lines = two ways of writing the same thing. */
    lines: string[];
};

const VENDOR_TEMPLATES: Template[] = [
    {
        type: 'broiler',
        explain: t('Broiler rate, per maund (40 kg). A rate per kg works too.'),
        lines: ['BROILER 20800 MAUND', 'BROILER 520'],
    },
    {
        type: 'breeder',
        explain: t('Breeder rate, in rupees per kg.'),
        lines: ['BREEDER 410'],
    },
    {
        type: 'layer',
        explain: t('Layer rate, in rupees for one piece.'),
        lines: ['LAYER 350'],
    },
];

const CUSTOMER_TEMPLATES: Template[] = [
    {
        type: 'broiler',
        explain: t('Broiler order, in kg or in maund (40 kg).'),
        lines: ['ORDER BROILER 200 KG', 'ORDER BROILER 5 MAUND'],
    },
    {
        type: 'breeder',
        explain: t('Breeder order, in kg.'),
        lines: ['ORDER BREEDER 50 KG'],
    },
    {
        type: 'layer',
        explain: t('Layer order, by number of pieces.'),
        lines: ['ORDER LAYER 30'],
    },
];

const SENDERS: { icon: LucideIcon; who: string; result: string }[] = [
    {
        icon: Store,
        who: t("A vendor's saved number"),
        result: t('the message is saved as a rate.'),
    },
    {
        icon: UserRound,
        who: t("A customer's saved number"),
        result: t('the message becomes an order.'),
    },
    {
        icon: UserPlus,
        who: t('An unknown number that says ORDER'),
        result: t(
            'a new customer is made, and the order waits for you to check it.',
        ),
    },
];

function TemplateGroup({
    icon: Icon,
    title,
    intro,
    templates,
    copied,
    onCopy,
    children,
}: {
    icon: LucideIcon;
    title: string;
    /** Shown above the per-type templates. */
    intro?: ReactNode;
    templates: Template[];
    copied: string | null;
    onCopy: (text: string) => void;
    children: ReactNode;
}) {
    return (
        <div className="grid content-start gap-3">
            <h3 className="flex items-center gap-2 text-sm font-bold">
                <span className="flex size-8 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange">
                    <Icon className="size-4" aria-hidden="true" />
                </span>
                {title}
            </h3>
            {intro}
            {templates.map((template) => (
                <div
                    key={template.type}
                    className="grid gap-2 rounded-xl border p-3"
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <TypeBadge type={template.type} />
                        <p className="min-w-0 flex-1 basis-40 text-xs text-muted-foreground">
                            {template.explain}
                        </p>
                    </div>
                    {template.lines.map((line) => (
                        <CopyBox
                            key={line}
                            text={line}
                            copied={copied === line}
                            onCopy={onCopy}
                        />
                    ))}
                </div>
            ))}
            <ul className="grid gap-1.5 text-xs text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-semibold [&_code]:text-foreground">
                {children}
            </ul>
        </div>
    );
}

/** The six messages people can send, each in a box that copies on tap. */
export function MessageTemplates() {
    const [copied, copy] = useClipboard();

    return (
        <Panel>
            <PanelHeader
                title={t('Message templates')}
                description={t(
                    'What to send on WhatsApp. Tap a box to copy it, then share it with your vendors and customers.',
                )}
            />
            <div className="grid gap-6 px-5 pt-5 pb-6 sm:px-6 lg:grid-cols-2">
                <TemplateGroup
                    icon={Store}
                    title={t('Vendors send rates')}
                    intro={
                        <div className="grid gap-2.5 rounded-xl border border-brand-orange/30 bg-brand-orange/[0.04] p-3">
                            <div>
                                <p className="text-sm font-bold">
                                    {t('A full message, with the farm')}
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {t(
                                        "The type and today's rate, then the farm name, address and contact number. The driver sees the farm.",
                                    )}
                                </p>
                            </div>
                            <CopyBox
                                text={RATE_MESSAGE}
                                copied={copied === RATE_MESSAGE}
                                onCopy={copy}
                            />
                            <ul className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                                {RATE_MESSAGE_LINES.map(({ line, explain }) => (
                                    <li key={line}>
                                        <code className="rounded bg-muted px-1 font-semibold text-foreground">
                                            {line.split(' ')[0]}
                                        </code>{' '}
                                        {explain}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    }
                    templates={VENDOR_TEMPLATES}
                    copied={copied}
                    onCopy={copy}
                >
                    <li>
                        •{' '}
                        <RichText
                            text={t(
                                'Can add `QTY 1500` (how much they have) and `NOTE ready after 4pm`.',
                            )}
                        />
                    </li>
                    <li>• {t('Several lines in one message are fine.')}</li>
                    <li>
                        •{' '}
                        <RichText
                            text={t(
                                'Farm lines can also start with `FARM NAME`, `PHONE` or `MOBILE`, or in Urdu: `فارم`, `پتہ`, `رابطہ`.',
                            )}
                        />
                    </li>
                    <li>
                        •{' '}
                        <RichText
                            text={t(
                                'The old `RATE 520` still works and means broiler.',
                            )}
                        />
                    </li>
                </TemplateGroup>

                <TemplateGroup
                    icon={UserRound}
                    title={t('Customers send orders')}
                    templates={CUSTOMER_TEMPLATES}
                    copied={copied}
                    onCopy={copy}
                >
                    <li>
                        • {t('Several lines in one message make one order.')}
                    </li>
                    <li>
                        •{' '}
                        <RichText
                            text={t(
                                'Add `KAL` or `TOMORROW` for delivery the next day.',
                            )}
                        />
                    </li>
                </TemplateGroup>
            </div>

            <div className="border-t px-5 pt-5 pb-6 sm:px-6">
                <h3 className="text-sm font-bold">
                    {t('How the app knows who is writing')}
                </h3>
                <ul className="mt-3 grid gap-3 md:grid-cols-3">
                    {SENDERS.map(({ icon: Icon, who, result }) => (
                        <li
                            key={who}
                            className="flex gap-3 rounded-xl bg-muted/50 p-3"
                        >
                            <Icon
                                className="mt-0.5 size-5 shrink-0 text-brand-orange"
                                aria-hidden="true"
                            />
                            <p className="text-sm">
                                <span className="font-semibold">{who}</span>
                                <span className="text-muted-foreground">
                                    : {result}
                                </span>
                            </p>
                        </li>
                    ))}
                </ul>
            </div>
        </Panel>
    );
}
