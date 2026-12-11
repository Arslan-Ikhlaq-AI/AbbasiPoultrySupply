import { Link, usePage } from "@inertiajs/react";
import type { LucideIcon } from "lucide-react";
import {
    Ban,
    Check,
    CheckCircle2,
    ClipboardList,
    Mail,
    Pencil,
    Phone,
    Search,
    ShieldCheck,
    Smartphone,
    Truck,
    UserPlus,
    Users as UsersIcon,
    Wallet,
} from "lucide-react";
import { useState } from "react";
import UserController from "@/actions/App/Http/Controllers/UserController";
import { EmptyState, Field, FormDialog, Page, Pill } from "@/components/app";
import type { Tone } from "@/components/app";
import { Panel } from "@/components/dashboard/panel";
import PasswordInput from "@/components/password-input";
import { ActiveToggle } from "@/components/setup/active-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { matches, NoMatches } from "@/components/fleet/config-list";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { index as driversIndex } from "@/routes/drivers";
import { index as usersIndex } from "@/routes/users";
import type { UserRole } from "@/types/auth";

type StaffUser = {
    id: number;
    name: string;
    email: string;
    phone: string | null;
    role: UserRole;
    role_label: string;
    is_active: boolean;
    /** A Munshi allowed to use the mobile app. */
    app_access: boolean;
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
        tone: "warning",
        explain: t("Everything, including users, roles and configuration."),
    },
    manager: {
        icon: ClipboardList,
        tone: "info",
        explain: t("Buying, orders, drivers and stock."),
    },
    accountant: {
        icon: Wallet,
        tone: "good",
        explain: t(
            "Collects payments and sees the reports. Can be allowed the mobile app.",
        ),
    },
    driver: {
        icon: Truck,
        tone: "muted",
        explain: t(
            "Only their own pickups and deliveries, in the driver app. Gets a driver profile.",
        ),
    },
};

export default function Users({ users, roles }: Props) {
    const me = usePage().props.auth.user.id;
    const [form, setForm] = useState<{ open: boolean; user: StaffUser | null }>(
        { open: false, user: null },
    );
    const [roleFilter, setRoleFilter] = useState<UserRole | "all">("all");
    const [search, setSearch] = useState("");

    const editing = form.user;
    const activeCount = users.filter((u) => u.is_active).length;
    const shown = users.filter(
        (u) =>
            (roleFilter === "all" || u.role === roleFilter) &&
            matches(search, u.name, u.email, u.phone),
    );

    return (
        <Page
            eyebrow={t("Configuration")}
            title={t("Users & roles")}
            description={t(
                "Everyone who can log in: super admins, managers, accountants and drivers, and what each one may do.",
            )}
            actions={
                <Button
                    onClick={() => setForm({ open: true, user: null })}
                    className="h-11 rounded-xl px-5 font-bold shadow-md shadow-primary/20"
                >
                    <UserPlus />
                    {t("Add user")}
                </Button>
            }
        >
            {/* One card per role: how many, what they may do; tap to show only them. */}
            <section
                aria-label={t("Roles")}
                className="grid grid-cols-2 gap-3 xl:grid-cols-4"
            >
                {roles.map((role) => {
                    const info = ROLE_INFO[role.value];
                    const Icon = info.icon;
                    const count = users.filter(
                        (u) => u.role === role.value,
                    ).length;
                    const selected = roleFilter === role.value;

                    return (
                        <button
                            key={role.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                                setRoleFilter(selected ? "all" : role.value)
                            }
                            className={cn(
                                "flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 text-start shadow-card transition-all hover:-translate-y-0.5 hover:shadow-card-hover focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                                selected &&
                                    "border-primary ring-1 ring-primary",
                            )}
                        >
                            <span className="flex items-center justify-between gap-2">
                                <Pill tone={info.tone} icon={Icon}>
                                    {t(role.label)}
                                </Pill>
                                <span className="text-2xl font-bold tabular-nums">
                                    {count}
                                </span>
                            </span>
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                                {info.explain}
                            </span>
                        </button>
                    );
                })}
            </section>

            <Panel>
                <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="relative w-full sm:max-w-xs">
                        <Search
                            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <Input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t("Search name, email, phone")}
                            aria-label={t("Search name, email, phone")}
                            className="h-10 rounded-xl ps-9"
                        />
                    </div>
                    <p className="text-xs font-medium text-muted-foreground">
                        {roleFilter !== "all" && (
                            <button
                                type="button"
                                onClick={() => setRoleFilter("all")}
                                className="me-3 font-semibold text-primary hover:underline"
                            >
                                {t("Show all roles")}
                            </button>
                        )}
                        {t(":count in total · :active_count can log in", {
                            count: users.length,
                            active_count: activeCount,
                        })}
                    </p>
                </div>

                {users.length === 0 ? (
                    <EmptyState
                        icon={UsersIcon}
                        title={t("No logins yet")}
                        description={t(
                            'Press "Add user" to give someone a login.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : shown.length === 0 ? (
                    <NoMatches
                        onClear={() => {
                            setSearch("");
                            setRoleFilter("all");
                        }}
                    />
                ) : (
                    <ul className="divide-y">
                        {shown.map((user) => (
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
                        ? t("Change :name", { name: editing.name })
                        : t("Add a user")
                }
                description={
                    editing
                        ? t(
                              "Change their details, what they may do, or their password.",
                          )
                        : t(
                              "They log in with the email (or phone) and password you enter here, on the website or in the app.",
                          )
                }
                action={
                    editing
                        ? UserController.update.form(editing.id)
                        : UserController.store.form()
                }
                submitLabel={editing ? t("Save changes") : t("Add user")}
                formKey={editing?.id ?? "new"}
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
                "flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors hover:bg-muted/30 sm:px-6",
                !user.is_active && "bg-muted/40",
            )}
        >
            <span
                className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground uppercase",
                    !user.is_active && "opacity-50",
                )}
                aria-hidden="true"
            >
                {user.name.trim().charAt(0) || "?"}
            </span>

            <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="truncate">{user.name}</span>
                    {isMe && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                            {t("You")}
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
                {user.role === "driver" && (
                    <Link href={driversIndex()}>
                        <Pill tone="info" icon={Smartphone}>
                            {user.driver_id
                                ? t("Driver app · profile linked")
                                : t("Driver app")}
                        </Pill>
                    </Link>
                )}
                {user.role === "accountant" && user.app_access && (
                    <Pill tone="info" icon={Smartphone}>
                        {t("Munshi app")}
                    </Pill>
                )}
                {user.is_active ? (
                    <Pill tone="good" icon={CheckCircle2}>
                        {t("Active")}
                    </Pill>
                ) : (
                    <Pill tone="critical" icon={Ban}>
                        {t("Cannot log in")}
                    </Pill>
                )}
            </div>

            <Button
                variant="outline"
                onClick={onEdit}
                className="ms-auto h-11 rounded-xl font-semibold"
                aria-label={t("Change :name", { name: user.name })}
            >
                <Pencil />
                {t("Change")}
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
    const [role, setRole] = useState<UserRole>(user?.role ?? "manager");

    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t("Name")}
                    htmlFor="user-name"
                    error={errors.name}
                >
                    <Input
                        id="user-name"
                        name="name"
                        required
                        autoFocus={!user}
                        defaultValue={user?.name ?? ""}
                        autoComplete="off"
                        className="h-12"
                    />
                </Field>
                <Field
                    label={t("Phone")}
                    htmlFor="user-phone"
                    optional={role !== "driver"}
                    hint={
                        role === "driver"
                            ? t("Needed for drivers. They can log in with it.")
                            : role === "accountant"
                              ? t("They can log in to the app with it too.")
                              : undefined
                    }
                    error={errors.phone}
                >
                    <Input
                        id="user-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        required={role === "driver"}
                        maxLength={20}
                        defaultValue={user?.phone ?? ""}
                        placeholder="0300 1234567"
                        autoComplete="off"
                        className="h-12"
                    />
                </Field>
            </div>

            <Field
                label={t("Email")}
                htmlFor="user-email"
                hint={t("They type this to log in.")}
                error={errors.email}
            >
                <Input
                    id="user-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    required
                    defaultValue={user?.email ?? ""}
                    autoComplete="off"
                    className="h-12"
                />
            </Field>

            <Field label={t("What may they do?")} error={errors.role}>
                <input type="hidden" name="role" value={role} />
                <div
                    role="radiogroup"
                    aria-label={t("Role")}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                    {roles.map((option) => {
                        const info = ROLE_INFO[option.value];
                        const Icon = info.icon;
                        const selected = option.value === role;
                        // The owner cannot take away their own owner access.
                        const locked = isMe && option.value !== "admin";

                        return (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                disabled={locked}
                                onClick={() => setRole(option.value)}
                                className={cn(
                                    "flex min-h-20 items-start gap-3 rounded-xl border-2 p-3 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
                                    selected
                                        ? "border-primary bg-primary/[0.06]"
                                        : "bg-card hover:bg-muted",
                                )}
                            >
                                <span
                                    className={cn(
                                        "flex size-10 shrink-0 items-center justify-center rounded-lg",
                                        selected
                                            ? "bg-primary text-primary-foreground"
                                            : "bg-muted text-muted-foreground",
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
                            "This is your own login, so it stays an owner login.",
                        )}
                    </p>
                )}
                {role === "driver" && !user?.driver_id && (
                    <p className="flex items-start gap-1.5 text-xs font-medium text-muted-foreground">
                        <Truck
                            className="mt-px size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        {t(
                            "A driver profile is made for them too (Configuration → Drivers), so they can be given trips and show in the driver settlement.",
                        )}
                    </p>
                )}
            </Field>

            <Field
                label={user ? t("New password") : t("Password")}
                htmlFor="user-password"
                optional={user !== null}
                hint={
                    user
                        ? t("Leave empty to keep the password they have now.")
                        : t(
                              "12 or more characters, with a capital letter, a number and a symbol.",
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

            {role === "accountant" && (
                <ActiveToggle
                    name="app_access"
                    defaultChecked={user?.app_access ?? false}
                    label={t("Can use the mobile app")}
                    hint={t(
                        "They log in to the Abbasi app with their email or phone and this password, and see the Collection screen: yesterday's deliveries, unpaid orders and everyone who owes. Untick to stop it; they are signed out of the app.",
                    )}
                />
            )}

            <ActiveToggle
                defaultChecked={user?.is_active ?? true}
                disabled={isMe}
                label={t("Can log in")}
                hint={
                    isMe
                        ? t("You cannot switch off your own login.")
                        : t(
                              "Untick to stop this person logging in. They are also signed out of the mobile app.",
                          )
                }
            />
        </>
    );
}

Users.layout = {
    breadcrumbs: [
        { title: t("Configuration"), href: usersIndex() },
        { title: t("Users & roles"), href: usersIndex() },
    ],
};
