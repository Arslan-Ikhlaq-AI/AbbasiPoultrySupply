import { Form, Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    Handshake,
    MapPin,
    Phone,
    Power,
    StickyNote,
    Store,
    UserRound,
    Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import VendorController from '@/actions/App/Http/Controllers/VendorController';
import {
    Field,
    moneyInputClass,
    Page,
    Pill,
    RupeePrefix,
} from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { VendorAvatar } from '@/components/purchasing/vendor-avatar';
import { VendorKindPill } from '@/components/purchasing/vendor-kind';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { create, edit, index as vendorsIndex } from '@/routes/vendors';
import type { Vendor, VendorKind } from '@/types/purchasing';

/** The vendor being edited: the fields of the form plus a short summary. */
type EditableVendor = Omit<Vendor, 'latest_rate' | 'today_rates'>;

type Props = {
    /** null = adding a new vendor */
    vendor: EditableVendor | null;
};

/** What the profile card beside the form shows while you type. */
type Draft = {
    name: string;
    kind: VendorKind;
    phone: string;
    contact: string;
    location: string;
    opening: string;
    active: boolean;
};

const KINDS: {
    value: VendorKind;
    label: string;
    hint: string;
    icon: LucideIcon;
}[] = [
    { value: 'vendor', label: t('Vendor'), hint: t('A farm'), icon: Store },
    {
        value: 'broker',
        label: t('Broker'),
        hint: t('A middleman'),
        icon: Handshake,
    },
];

const inputClass = 'h-11 rounded-lg';

/** The fields from top to bottom, so a failed save can jump to the first error. */
const FIELD_ORDER = [
    'name',
    'contact_person',
    'phone',
    'location',
    'opening_balance',
    'notes',
];

function focusFirstError(errors: Record<string, string>) {
    const name = FIELD_ORDER.find((field) => errors[field]);
    const input = name
        ? document.querySelector<HTMLElement>(`[name="${name}"]`)
        : null;

    input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    input?.focus({ preventScroll: true });
}

/** One page to add a vendor or change an existing one. */
export default function VendorForm({ vendor }: Props) {
    const [draft, setDraft] = useState<Draft>({
        name: vendor?.name ?? '',
        kind: vendor?.kind ?? 'vendor',
        phone: vendor?.phone_display ?? '',
        contact: vendor?.contact_person ?? '',
        location: vendor?.location ?? '',
        opening: vendor?.opening_balance ? String(vendor.opening_balance) : '',
        active: vendor?.is_active ?? true,
    });
    const update = (change: Partial<Draft>) =>
        setDraft((d) => ({ ...d, ...change }));

    return (
        <Page
            eyebrow={t('Vendors')}
            title={vendor ? t('Edit vendor') : t('Add vendor')}
            description={
                vendor
                    ? t('Change their details and save.')
                    : t(
                          'Add a farm or broker you buy from. Then you can save their rates every day.',
                      )
            }
            actions={
                <Button
                    asChild
                    variant="outline"
                    className="h-10 rounded-xl px-4 font-semibold"
                >
                    <Link href={vendorsIndex()}>
                        <ArrowLeft />
                        {t('Back to vendors')}
                    </Link>
                </Button>
            }
        >
            <Form
                {...(vendor
                    ? VendorController.update.form(vendor.id)
                    : VendorController.store.form())}
                options={{ preserveScroll: true }}
                onError={focusFirstError}
                className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]"
            >
                {({ processing, errors }) => (
                    <>
                        {/* Right column, top: how the vendor will look. On phones only when editing. */}
                        <div
                            className={cn(
                                'xl:col-start-2 xl:row-start-1',
                                !vendor && 'hidden xl:block',
                            )}
                        >
                            <ProfileCard draft={draft} vendor={vendor} />
                        </div>

                        {/* Left column: the main details */}
                        <div className="grid min-w-0 gap-6 xl:col-start-1 xl:row-span-2 xl:row-start-1">
                            <FormCard
                                icon={UserRound}
                                title={t('Who they are')}
                                description={t(
                                    'A farm you buy from directly, or a broker who buys for you.',
                                )}
                            >
                                <Field
                                    label={t('This is a')}
                                    error={errors.kind}
                                >
                                    <KindPicker
                                        value={draft.kind}
                                        onChange={(kind) => update({ kind })}
                                    />
                                </Field>

                                <div className="grid gap-5 md:grid-cols-2">
                                    <Field
                                        label={t('Name')}
                                        htmlFor="vendor-name"
                                        error={errors.name}
                                    >
                                        <Input
                                            id="vendor-name"
                                            name="name"
                                            required
                                            autoFocus={!vendor}
                                            maxLength={255}
                                            defaultValue={vendor?.name}
                                            onChange={(e) =>
                                                update({ name: e.target.value })
                                            }
                                            placeholder={t(
                                                'e.g. Green Valley Poultry Farm',
                                            )}
                                            className={inputClass}
                                        />
                                    </Field>

                                    <Field
                                        label={t('Contact person')}
                                        htmlFor="vendor-contact"
                                        error={errors.contact_person}
                                        optional
                                    >
                                        <Input
                                            id="vendor-contact"
                                            name="contact_person"
                                            maxLength={255}
                                            defaultValue={
                                                vendor?.contact_person ?? ''
                                            }
                                            onChange={(e) =>
                                                update({
                                                    contact: e.target.value,
                                                })
                                            }
                                            className={inputClass}
                                        />
                                    </Field>
                                </div>
                            </FormCard>

                            <FormCard
                                icon={Phone}
                                title={t('How to reach them')}
                                description={t(
                                    'Their WhatsApp rate messages are matched by this phone number.',
                                )}
                            >
                                <div className="grid gap-5 md:grid-cols-2">
                                    <Field
                                        label={t('Phone / WhatsApp')}
                                        htmlFor="vendor-phone"
                                        error={errors.phone}
                                    >
                                        <Input
                                            id="vendor-phone"
                                            name="phone"
                                            type="tel"
                                            required
                                            inputMode="tel"
                                            defaultValue={vendor?.phone_display}
                                            onChange={(e) =>
                                                update({
                                                    phone: e.target.value,
                                                })
                                            }
                                            placeholder="0300 1234567"
                                            className={inputClass}
                                        />
                                    </Field>

                                    <Field
                                        label={t('Location')}
                                        htmlFor="vendor-location"
                                        error={errors.location}
                                        optional
                                    >
                                        <Input
                                            id="vendor-location"
                                            name="location"
                                            maxLength={255}
                                            defaultValue={
                                                vendor?.location ?? ''
                                            }
                                            onChange={(e) =>
                                                update({
                                                    location: e.target.value,
                                                })
                                            }
                                            placeholder={t(
                                                'Village, city or farm address',
                                            )}
                                            className={inputClass}
                                        />
                                    </Field>
                                </div>
                            </FormCard>

                            <FormCard
                                icon={StickyNote}
                                title={t('Notes')}
                                description={t(
                                    'Anything the office should remember about them.',
                                )}
                            >
                                <Field
                                    label={t('Notes')}
                                    htmlFor="vendor-notes"
                                    error={errors.notes}
                                    optional
                                >
                                    <Textarea
                                        id="vendor-notes"
                                        name="notes"
                                        rows={5}
                                        maxLength={2000}
                                        defaultValue={vendor?.notes ?? ''}
                                        placeholder={t(
                                            'Payment terms, best time to call…',
                                        )}
                                        className="rounded-lg"
                                    />
                                </Field>
                            </FormCard>
                        </div>

                        {/* Right column, below the profile: money and status */}
                        <div className="grid min-w-0 gap-6 xl:col-start-2 xl:row-start-2">
                            <FormCard
                                icon={Wallet}
                                title={t('Money')}
                                description={t(
                                    'Purchases and payments are added on top of this by themselves.',
                                )}
                            >
                                <Field
                                    label={t('Already payable')}
                                    htmlFor="vendor-opening-balance"
                                    error={errors.opening_balance}
                                    hint={t(
                                        'Money payable to them from before using this app. Leave empty if nothing.',
                                    )}
                                    optional
                                >
                                    <div className="relative">
                                        <RupeePrefix />
                                        <Input
                                            id="vendor-opening-balance"
                                            name="opening_balance"
                                            type="number"
                                            inputMode="decimal"
                                            min="0"
                                            step="1"
                                            defaultValue={
                                                vendor?.opening_balance || ''
                                            }
                                            onChange={(e) =>
                                                update({
                                                    opening: e.target.value,
                                                })
                                            }
                                            placeholder="0"
                                            className={cn(
                                                moneyInputClass,
                                                inputClass,
                                            )}
                                        />
                                    </div>
                                </Field>
                            </FormCard>

                            <FormCard icon={Power} title={t('Status')}>
                                <ActiveSwitch
                                    checked={draft.active}
                                    onChange={(active) => update({ active })}
                                />
                            </FormCard>
                        </div>

                        {/* Floats at the bottom of the screen, across the whole page, while the form is long. */}
                        <div className="sticky bottom-4 z-10 col-span-full flex flex-col-reverse gap-2 rounded-2xl border bg-card/90 p-3 shadow-card-hover backdrop-blur sm:flex-row sm:justify-end">
                            <Button
                                asChild
                                variant="ghost"
                                className="h-11 rounded-xl px-5"
                            >
                                <Link href={vendorsIndex()}>{t('Cancel')}</Link>
                            </Button>
                            <Button
                                type="submit"
                                disabled={processing}
                                className="h-11 rounded-xl px-6 font-semibold shadow-sm shadow-primary/25"
                            >
                                {processing ? <Spinner /> : <Check />}
                                {vendor ? t('Save changes') : t('Add vendor')}
                            </Button>
                        </div>
                    </>
                )}
            </Form>
        </Page>
    );
}

/** A white card for one part of the form, with an icon, a title and a line about it. */
function FormCard({
    icon: Icon,
    title,
    description,
    children,
}: {
    icon: LucideIcon;
    title: string;
    description?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Panel>
            <header className="flex items-center gap-3.5 border-b px-5 py-4 sm:px-6">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-[15px] leading-tight font-bold">
                        {title}
                    </h2>
                    {description && (
                        <p className="mt-1 text-sm text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
            </header>
            <div className="grid gap-5 px-5 py-5 sm:px-6">{children}</div>
        </Panel>
    );
}

/** Vendor or broker, as two cards to pick from (real radio buttons underneath). */
function KindPicker({
    value,
    onChange,
}: {
    value: VendorKind;
    onChange: (kind: VendorKind) => void;
}) {
    return (
        <div
            role="radiogroup"
            aria-label={t('Vendor or broker')}
            className="grid grid-cols-2 gap-3"
        >
            {KINDS.map((k) => {
                const selected = k.value === value;

                return (
                    <label
                        key={k.value}
                        className={cn(
                            'relative flex cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 transition-[border-color,background-color,box-shadow] has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 sm:p-3.5',
                            selected
                                ? 'border-primary bg-primary/[0.04] ring-1 ring-primary'
                                : 'hover:border-primary/40 hover:bg-muted/40',
                        )}
                    >
                        <input
                            type="radio"
                            name="kind"
                            value={k.value}
                            checked={selected}
                            onChange={() => onChange(k.value)}
                            className="sr-only"
                        />
                        <span
                            className={cn(
                                'flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors',
                                selected
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-muted text-muted-foreground',
                            )}
                        >
                            <k.icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                            <span className="block leading-tight font-semibold">
                                {k.label}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                                {k.hint}
                            </span>
                        </span>
                        <span
                            aria-hidden="true"
                            className={cn(
                                'ms-auto hidden size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors sm:flex',
                                selected
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'border-input',
                            )}
                        >
                            {selected && (
                                <Check className="size-3" strokeWidth={3} />
                            )}
                        </span>
                    </label>
                );
            })}
        </div>
    );
}

/** "Active" as an on/off switch. A plain checkbox underneath, so the form sends it as before. */
function ActiveSwitch({
    checked,
    onChange,
}: {
    checked: boolean;
    onChange: (checked: boolean) => void;
}) {
    return (
        <label
            htmlFor="vendor-active"
            className="-m-1 flex cursor-pointer items-center justify-between gap-4 rounded-lg p-1 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
        >
            <span className="min-w-0">
                <span className="block text-sm font-semibold">
                    {t('Active')}
                </span>
                <span className="block text-xs text-muted-foreground">
                    {t(
                        'Untick when you stop buying from them. Their history is kept.',
                    )}
                </span>
            </span>
            <span className="relative inline-flex shrink-0">
                <input
                    id="vendor-active"
                    type="checkbox"
                    role="switch"
                    name="is_active"
                    value="1"
                    checked={checked}
                    onChange={(e) => onChange(e.target.checked)}
                    className="peer sr-only"
                />
                <span
                    aria-hidden="true"
                    className="h-6 w-11 rounded-full bg-input transition-colors peer-checked:bg-primary"
                />
                <span
                    aria-hidden="true"
                    className="absolute start-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5"
                />
            </span>
        </label>
    );
}

/**
 * How the vendor will look, updated while you type. When editing it also
 * shows what we owe them, counting a changed "Already payable".
 */
function ProfileCard({
    draft,
    vendor,
}: {
    draft: Draft;
    vendor: EditableVendor | null;
}) {
    const balance = vendor
        ? vendor.balance - vendor.opening_balance + (Number(draft.opening) || 0)
        : null;

    return (
        <Panel className="overflow-hidden">
            {/* A soft band in the brand blue */}
            <div className="h-20 bg-gradient-to-br from-primary/25 via-primary/10 to-brand-gold/20" />

            <div className="-mt-9 px-5 pb-5">
                <VendorAvatar
                    name={draft.name}
                    className="size-[4.5rem] border-4 border-card bg-card text-xl shadow-sm ring-0"
                />
                <p className="mt-3 truncate text-lg leading-tight font-bold">
                    {draft.name.trim() || t('New vendor')}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                    <VendorKindPill kind={draft.kind} />
                    {draft.active ? (
                        <Pill tone="good" icon={CheckCircle2}>
                            {t('Active')}
                        </Pill>
                    ) : (
                        <Pill tone="muted">{t('Not active')}</Pill>
                    )}
                </div>

                <dl className="mt-5 grid gap-3 text-sm">
                    <Detail icon={Phone} label={t('Phone / WhatsApp')}>
                        {draft.phone.trim() && (
                            <bdi dir="ltr" className="tabular-nums">
                                {draft.phone}
                            </bdi>
                        )}
                    </Detail>
                    <Detail icon={UserRound} label={t('Contact person')}>
                        {draft.contact.trim()}
                    </Detail>
                    <Detail icon={MapPin} label={t('Location')}>
                        {draft.location.trim()}
                    </Detail>
                </dl>
            </div>

            {vendor && balance !== null && (
                <dl className="grid grid-cols-2 divide-x border-t bg-muted/30 rtl:divide-x-reverse">
                    <div className="px-5 py-4">
                        <dt className="text-xs font-medium text-muted-foreground">
                            {balance < 0 ? t('Paid in advance') : t('Payable')}
                        </dt>
                        <dd className="mt-0.5 text-lg font-bold tabular-nums">
                            {formatRupees(Math.abs(balance))}
                        </dd>
                    </div>
                    <div className="px-5 py-4">
                        <dt className="text-xs font-medium text-muted-foreground">
                            {t('Saved rates')}
                        </dt>
                        <dd className="mt-0.5 text-lg font-bold tabular-nums">
                            {vendor.rates_count}
                        </dd>
                    </div>
                </dl>
            )}
        </Panel>
    );
}

function Detail({
    icon: Icon,
    label,
    children,
}: {
    icon: LucideIcon;
    label: string;
    children: ReactNode;
}) {
    return (
        <div className="flex items-center gap-3">
            <dt className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
                <span className="sr-only">{label}</span>
            </dt>
            <dd className="min-w-0 truncate font-medium">
                {children || <span className="text-muted-foreground">—</span>}
            </dd>
        </div>
    );
}

VendorForm.layout = (props: Props) => ({
    breadcrumbs: [
        { title: t('Vendors'), href: vendorsIndex() },
        props.vendor
            ? {
                  title: t('Edit :name', { name: props.vendor.name }),
                  href: edit(props.vendor.id),
              }
            : { title: t('Add vendor'), href: create() },
    ],
});
