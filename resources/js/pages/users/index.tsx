import { Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Ban,
    Check,
    CheckCircle2,
    ClipboardList,
    Mail,
    Pencil,
    Phone,
    ShieldCheck,
    Truck,
    UserPlus,
    Users as UsersIcon,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import UserController from '@/actions/App/Http/Controllers/UserController';
import { EmptyState, Field, FormDialog, Page, Pill } from '@/components/app';
import type { Tone } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import PasswordInput from '@/components/password-input';
import { ActiveToggle } from '@/components/setup/active-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as fleetIndex } from '@/routes/fleet';
import { index as usersIndex } from '@/routes/users';
import type { UserRole } from '@/types/auth';

type StaffUser = {
    id: number;
    name: string;
    email: string;
    phone: string | null;
    role: UserRole;
    role_label: string;
    is_active: boolean;
    /** Set when this login belongs to a driver profile. */
    driver_id: number | null;
};

type RoleOption = { value: UserRole; label: string };

type Props = {
    users: StaffUser[];
    roles: RoleOption[];
};

/** What each role may do, in one plain line. */
const ROLE_INFO: Record<
    UserRole,
    { icon: LucideIcon; tone: Tone; explain: string }
> = {
    admin: {
        icon: ShieldCheck,
        tone: 'warning',
        explain: t('Everything, including staff logins and setup.'),
    },
    manager: {
        icon: ClipboardList,
        tone: 'info',
        explain: t('Buying, orders, drivers and stock.'),
    },
    accountant: {
        icon: Wallet,
        tone: 'good',
        explain: t('Collects payments and sees the reports.'),
    },
    driver: {
        icon: Truck,
        tone: 'muted',
        explain: t('Only their own tasks, in the mobile app.'),
    },
};

export default function Users({ users, roles }: Props) {
    const me = usePage().props.auth.user.id;
    const [form, setForm] = useState<{ open: boolean; user: StaffUser | null }>(
        { open: false, user: null },
    );

    const editing = form.user;
    const activeCount = users.filter((u) => u.is_active).length;

    return (
        <Page
            eyebrow={t('Setup')}
            title={t('Staff logins')}
            description={t(
                'The people who can log in, and what each one is allowed to do.',
            )}
            actions={
                <Button
                    onClick={() => setForm({ open: true, user: null })}
                    className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                >
                    <UserPlus />
                    {t('Add person')}
                </Button>
            }
        >
            {/* Where driver logins come from */}
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
                    <Truck className="size-5" aria-hidden="true" />
                </span>
                <p className="min-w-0 flex-1 basis-56 text-sm">
                    <span className="font-bold">{t('Adding a driver?')}</span>{' '}
                    <span className="text-muted-foreground">
                        {t(
                            "Driver logins are normally made on the Drivers & vehicles page, together with the driver's details.",
                        )}
                    </span>
                </p>
                <Button
                    asChild
                    variant="outline"
                    className="h-11 rounded-xl font-semibold"
                >
                    <Link href={fleetIndex()}>
                        <Truck />
                        {t('Drivers & vehicles')}
                    </Link>
                </Button>
            </div>

            <Panel>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
                    <h2 className="text-base font-bold">{t('People')}</h2>
                    <p className="text-xs font-medium text-muted-foreground">
                        {t(':count in total · :active_count can log in', {
                            count: users.length,
                            active_count: activeCount,
                        })}
                    </p>
                </div>

                {users.length === 0 ? (
                    <EmptyState
                        icon={UsersIcon}
                        title={t('No logins yet')}
                        description={t(
                            'Press "Add person" to give someone a login.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <ul className="mt-4 divide-y border-t">
                        {users.map((user) => (
                            <UserRow
                                key={user.id}
                                user={user}
                                isMe={user.id === me}
                                onEdit={() => setForm({ open: true, user })}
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
                        : t('Add a person')
                }
                description={
                    editing
                        ? t(
                              'Change their details, what they may do, or their password.',
                          )
                        : t(
                              'They log in with the email and password you enter here.',
                          )
                }
                action={
                    editing
                        ? UserController.update.form(editing.id)
                        : UserController.store.form()
                }
                submitLabel={editing ? t('Save changes') : t('Add person')}
                formKey={editing?.id ?? 'new'}
                wide
            >
                {(errors) => (
                    <UserFields
                        user={editing}
                        roles={roles}
                        isMe={editing?.id === me}
                        errors={errors}
                    />
                )}
            </FormDialog>
        </Page>
    );
}

function UserRow({
    user,
    isMe,
    onEdit,
}: {
    user: StaffUser;
    isMe: boolean;
    onEdit: () => void;
}) {
    const info = ROLE_INFO[user.role];

    return (
        <li
            className={cn(
                'flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-6',
                !user.is_active && 'bg-muted/40',
            )}
        >
            <span
                className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground uppercase',
                    !user.is_active && 'opacity-50',
                )}
                aria-hidden="true"
            >
                {user.name.trim().charAt(0) || '?'}
            </span>

            <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="truncate">{user.name}</span>
                    {isMe && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                            {t('You')}
                        </span>
                    )}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <Mail
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="truncate">{user.email}</span>
                    </span>
                    {user.phone && (
                        <span className="flex items-center gap-1.5 tabular-nums">
                            <Phone
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            {user.phone}
                        </span>
                    )}
                </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <Pill tone={info.tone} icon={info.icon}>
                    {t(user.role_label)}
                </Pill>
                {user.is_active ? (
                    <Pill tone="good" icon={CheckCircle2}>
                        {t('Active')}
                    </Pill>
                ) : (
                    <Pill tone="critical" icon={Ban}>
                        {t('Cannot log in')}
                    </Pill>
                )}
            </div>

            <Button
                variant="outline"
                onClick={onEdit}
                className="ms-auto h-11 rounded-xl font-semibold"
                aria-label={t('Change :name', { name: user.name })}
            >
                <Pencil />
                {t('Change')}
            </Button>
        </li>
    );
}

function UserFields({
    user,
    roles,
    isMe,
    errors,
}: {
    user: StaffUser | null;
    roles: RoleOption[];
    isMe: boolean;
    errors: Record<string, string>;
}) {
    const [role, setRole] = useState<UserRole>(user?.role ?? 'manager');

    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Name')}
                    htmlFor="user-name"
                    error={errors.name}
                >
                    <Input
                        id="user-name"
                        name="name"
                        required
                        autoFocus={!user}
                        defaultValue={user?.name ?? ''}
                        autoComplete="off"
                        className="h-12"
                    />
                </Field>
                <Field
                    label={t('Phone')}
                    htmlFor="user-phone"
                    optional
                    error={errors.phone}
                >
                    <Input
                        id="user-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        maxLength={20}
                        defaultValue={user?.phone ?? ''}
                        placeholder="0300 1234567"
                        autoComplete="off"
                        className="h-12"
                    />
                </Field>
            </div>

            <Field
                label={t('Email')}
                htmlFor="user-email"
                hint={t('They type this to log in.')}
                error={errors.email}
            >
                <Input
                    id="user-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    required
                    defaultValue={user?.email ?? ''}
                    autoComplete="off"
                    className="h-12"
                />
            </Field>

            <Field label={t('What may they do?')} error={errors.role}>
                <input type="hidden" name="role" value={role} />
                <div
                    role="radiogroup"
                    aria-label={t('Role')}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                    {roles.map((option) => {
                        const info = ROLE_INFO[option.value];
                        const Icon = info.icon;
                        const selected = option.value === role;
                        // The owner cannot take away their own owner access.
                        const locked = isMe && option.value !== 'admin';

                        return (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                disabled={locked}
                                onClick={() => setRole(option.value)}
                                className={cn(
                                    'flex min-h-20 items-start gap-3 rounded-xl border-2 p-3 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                                    selected
                                        ? 'border-primary bg-primary/[0.06]'
                                        : 'bg-card hover:bg-muted',
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex size-10 shrink-0 items-center justify-center rounded-lg',
                                        selected
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    {selected ? (
                                        <Check
                                            className="size-5"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Icon
                                            className="size-5"
                                            aria-hidden="true"
                                        />
                                    )}
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-sm font-bold">
                                        {t(option.label)}
                                    </span>
                                    <span className="block text-xs text-muted-foreground">
                                        {info.explain}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>
                {isMe && (
                    <p className="text-xs text-muted-foreground">
                        {t(
                            'This is your own login, so it stays an owner login.',
                        )}
                    </p>
                )}
                {role === 'driver' && !user?.driver_id && (
                    <p className="text-xs font-semibold text-status-warning-text">
                        {t(
                            'Tip: add drivers on the Drivers & vehicles page instead, so they also get their driver details.',
                        )}
                    </p>
                )}
            </Field>

            <Field
                label={user ? t('New password') : t('Password')}
                htmlFor="user-password"
                optional={user !== null}
                hint={
                    user
                        ? t('Leave empty to keep the password they have now.')
                        : t(
                              '12 or more characters, with a capital letter, a number and a symbol.',
                          )
                }
                error={errors.password}
            >
                <PasswordInput
                    id="user-password"
                    name="password"
                    required={!user}
                    autoComplete="new-password"
                    className="h-12"
                />
            </Field>

            <ActiveToggle
                defaultChecked={user?.is_active ?? true}
                disabled={isMe}
                label={t('Can log in')}
                hint={
                    isMe
                        ? t('You cannot switch off your own login.')
                        : t(
                              'Untick to stop this person logging in. They are also signed out of the mobile app.',
                          )
                }
            />
        </>
    );
}

Users.layout = {
    breadcrumbs: [{ title: t('Staff logins'), href: usersIndex() }],
};
