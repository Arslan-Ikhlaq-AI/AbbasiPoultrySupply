import { Link, usePage } from "@inertiajs/react";
import {
    CalendarCheck,
    KeyRound,
    Mail,
    Phone,
    Plus,
    Route,
    ShieldAlert,
    Smartphone,
    UserCheck,
    UserRound,
    Users,
} from "lucide-react";
import { useState } from "react";
import FleetController from "@/actions/App/Http/Controllers/FleetController";
import { EmptyState, FormDialog, Page, Pill } from "@/components/app";
import { Panel } from "@/components/dashboard/panel";
import {
    ActivePill,
    AddButton,
    ListToolbar,
    matches,
    NoMatches,
    RowActions,
    RowIcon,
    StatStrip,
} from "@/components/fleet/config-list";
import { DriverFormDialog } from "@/components/fleet/driver-form-dialog";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { index as assignmentsIndex } from "@/routes/assignments";
import { index as driversIndex } from "@/routes/drivers";
import { index as usersIndex } from "@/routes/users";
import type { Driver } from "@/types/app";

type DriverRow = Driver & { trips_count: number };

type Filter = "all" | "working" | "not_working" | "no_login";

export default function Drivers({ drivers }: { drivers: DriverRow[] }) {
    const { can } = usePage().props.auth;
    const [form, setForm] = useState<{ open: boolean; driver: Driver | null }>({
        open: false,
        driver: null,
    });
    const [deleting, setDeleting] = useState<DriverRow | null>(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<Filter>("all");

    const working = drivers.filter((d) => d.is_active);
    const withLogin = drivers.filter((d) => d.has_login);
    const noLogin = working.filter((d) => !d.has_login);

    const inFilter = (d: DriverRow) =>
        filter === "working"
            ? d.is_active
            : filter === "not_working"
              ? !d.is_active
              : filter === "no_login"
                ? d.is_active && !d.has_login
                : true;
    const shown = drivers.filter(
        (d) =>
            inFilter(d) &&
            matches(
                search,
                d.name,
                d.phone,
                d.phone_display,
                d.license_number,
                d.login_email,
            ),
    );

    return (
        <Page
            eyebrow={t("Configuration")}
            title={t("Drivers")}
            description={t(
                "Everyone who drives for us, and their login for the driver app. Choose who drives what each day on Driver assignments.",
            )}
            actions={
                <>
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card px-4 font-semibold"
                    >
                        <Link href={assignmentsIndex()}>
                            <CalendarCheck />
                            {t("Driver assignments")}
                        </Link>
                    </Button>
                    <AddButton
                        onClick={() => setForm({ open: true, driver: null })}
                    >
                        <Plus />
                        {t("Add driver")}
                    </AddButton>
                </>
            }
        >
            <StatStrip
                stats={[
                    {
                        label: t("All drivers"),
                        value: drivers.length,
                        icon: Users,
                    },
                    {
                        label: t("Working"),
                        value: working.length,
                        icon: UserCheck,
                        tone: "good",
                    },
                    {
                        label: t("With app login"),
                        value: withLogin.length,
                        icon: Smartphone,
                        tone: "info",
                    },
                    {
                        label: t("Working, no app login"),
                        value: noLogin.length,
                        icon: ShieldAlert,
                        tone: noLogin.length > 0 ? "warning" : "good",
                        hint:
                            noLogin.length > 0
                                ? t("They cannot use the driver app yet")
                                : t("Everyone can use the app"),
                    },
                ]}
            />

            <Panel>
                {drivers.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title={t("No drivers yet")}
                        description={t(
                            'Press "Add driver" to add the first person who drives for you.',
                        )}
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <>
                        <ListToolbar
                            search={search}
                            onSearch={setSearch}
                            placeholder={t("Search name, phone, licence")}
                            filter={filter}
                            onFilter={setFilter}
                            filters={[
                                {
                                    value: "all",
                                    label: t("All"),
                                    count: drivers.length,
                                },
                                {
                                    value: "working",
                                    label: t("Working"),
                                    count: working.length,
                                },
                                {
                                    value: "not_working",
                                    label: t("Not working"),
                                    count: drivers.length - working.length,
                                },
                                {
                                    value: "no_login",
                                    label: t("No app login"),
                                    count: noLogin.length,
                                },
                            ]}
                        />
                        {shown.length === 0 ? (
                            <NoMatches
                                onClear={() => {
                                    setSearch("");
                                    setFilter("all");
                                }}
                            />
                        ) : (
                            <ul className="divide-y">
                                {shown.map((driver) => (
                                    <DriverItem
                                        key={driver.id}
                                        driver={driver}
                                        onEdit={() =>
                                            setForm({ open: true, driver })
                                        }
                                        onDelete={() => setDeleting(driver)}
                                    />
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </Panel>

            {can.admin && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed bg-card/60 p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-blue/10 text-brand-blue dark:text-blue-300">
                        <KeyRound className="size-5" aria-hidden="true" />
                    </span>
                    <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">
                        {t(
                            "Logins for super admins, managers and accountants are made in Users & roles. A driver login made there gets a driver profile here too.",
                        )}
                    </p>
                    <Button
                        asChild
                        variant="outline"
                        className="h-10 rounded-xl font-semibold"
                    >
                        <Link href={usersIndex()}>{t("Users & roles")}</Link>
                    </Button>
                </div>
            )}

            <DriverFormDialog
                open={form.open}
                onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
                driver={form.driver}
            />

            <FormDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t("Delete this driver?")}
                description={
                    deleting
                        ? deleting.has_login
                            ? t(
                                  ':name will be removed, and their app login too. A driver who has already worked cannot be deleted: untick "Working with us" instead.',
                                  { name: deleting.name },
                              )
                            : t(
                                  ':name will be removed. A driver who has already worked cannot be deleted: untick "Working with us" instead.',
                                  { name: deleting.name },
                              )
                        : ""
                }
                action={
                    deleting
                        ? FleetController.destroyDriver.form(deleting.id)
                        : null
                }
                submitLabel={t("Delete driver")}
                destructive
            />
        </Page>
    );
}

function DriverItem({
    driver,
    onEdit,
    onDelete,
}: {
    driver: DriverRow;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <li
            className={cn(
                "flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors hover:bg-muted/30 sm:px-6",
                !driver.is_active && "bg-muted/30",
            )}
        >
            <RowIcon icon={UserRound} active={driver.is_active} />

            <div
                className={cn(
                    "min-w-0 flex-1 basis-56",
                    !driver.is_active && "opacity-70",
                )}
            >
                <p className="truncate font-bold">{driver.name}</p>
                <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5 tabular-nums">
                        <Phone className="size-3.5" aria-hidden="true" />
                        <bdi dir="ltr">{driver.phone_display}</bdi>
                    </span>
                    {driver.login_email && (
                        <span className="flex min-w-0 items-center gap-1.5">
                            <Mail
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span className="truncate">
                                {driver.login_email}
                            </span>
                        </span>
                    )}
                    {driver.license_number && (
                        <span>
                            {t("Licence :license_number", {
                                license_number: driver.license_number,
                            })}
                        </span>
                    )}
                </p>
                {driver.notes && (
                    <p className="mt-1.5 text-xs text-muted-foreground italic">
                        {driver.notes}
                    </p>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                <ActivePill
                    active={driver.is_active}
                    on={t("Working")}
                    off={t("Not working")}
                />
                {driver.has_login ? (
                    <Pill tone="info" icon={Smartphone}>
                        {t("App login")}
                    </Pill>
                ) : (
                    <Pill tone="warning" icon={ShieldAlert}>
                        {t("No app login")}
                    </Pill>
                )}
                <Pill icon={Route}>
                    {driver.trips_count === 1
                        ? t("1 trip")
                        : t(":count trips", {
                              count: formatNumber(driver.trips_count),
                          })}
                </Pill>
            </div>

            <div className="ms-auto flex items-center gap-2">
                <Button
                    variant="outline"
                    size="icon"
                    asChild
                    className="size-10 rounded-xl"
                >
                    <a
                        href={`tel:+${driver.phone}`}
                        aria-label={t("Call :name", { name: driver.name })}
                        title={t("Call :name", { name: driver.name })}
                    >
                        <Phone />
                    </a>
                </Button>
                <RowActions
                    name={driver.name}
                    onEdit={onEdit}
                    onDelete={onDelete}
                />
            </div>
        </li>
    );
}

Drivers.layout = {
    breadcrumbs: [
        { title: t("Configuration"), href: driversIndex() },
        { title: t("Drivers"), href: driversIndex() },
    ],
};
