import { ChevronDown, Truck, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { OrderStatusPill, Pill, TypeBadge } from "@/components/app";
import { SplitNote, SplitPill } from "@/components/orders/split-note";
import { Panel } from "@/components/dashboard/panel";
import { Button } from "@/components/ui/button";
import { formatDayLong, formatRupees } from "@/lib/format";
import { t } from "@/lib/i18n";
import { formatQty, formatTradeRate, rateSuffix } from "@/lib/poultry";
import type { PoultryType } from "@/lib/poultry";
import { cn } from "@/lib/utils";
import {
    Empty,
    Money,
    num,
    tableClass,
    td,
    th,
    theadClass,
} from "./settlement-ui";
import type { Settlement, TripDay } from "./types";

/** What a driver handed in, as saved when the day was settled (or the fallback). */
export function handedIn(
    settlement: Settlement | null,
    driverId: number,
    fallback: number,
): number {
    const value = settlement?.handovers[String(driverId)];

    return value === undefined ? fallback : Number(value);
}

export function tripTitle(trip: TripDay) {
    return t("Trip :number · :plate_number", {
        number: trip.number,
        plate_number: trip.vehicle.plate_number,
    });
}

function TripStatus({ status }: { status: TripDay["status"] }) {
    return (
        <Pill
            tone={
                status === "completed"
                    ? "good"
                    : status === "dispatched"
                      ? "info"
                      : "muted"
            }
        >
            {status === "completed"
                ? t("Trip done")
                : status === "dispatched"
                  ? t("On the road")
                  : t("Not started")}
        </Pill>
    );
}

/** "300 kg + 50 birds", one part per poultry type. */
function quantities(
    rows: TripDay["stock"],
    key: "total" | "delivered" | "left",
): string {
    const parts = rows
        .filter((r) => r[key] !== 0)
        .map((r) => formatQty(r.poultry_type as PoultryType, r[key]));

    return parts.length === 0 ? "—" : parts.join(" + ");
}

/**
 * One trip: one vehicle on one day with every driver who took it out.
 * Shows what went on the vehicle, what each customer got, what is left on
 * it, and the money each driver took.
 *
 * With `collapsible`, only the summary shows until "Show details" is pressed.
 */
export function TripReportCard({
    trip,
    settlement = null,
    showDate = false,
    collapsible = false,
}: {
    trip: TripDay;
    /** The driver settlement of the day, for the cash each driver handed in. */
    settlement?: Settlement | null;
    showDate?: boolean;
    collapsible?: boolean;
}) {
    const [open, setOpen] = useState(!collapsible);
    const { totals } = trip;
    const settled = settlement?.settled ?? false;
    const several = trip.drivers.length > 1;

    return (
        <Panel className="overflow-hidden print:break-inside-avoid print:shadow-none">
            <header className="flex flex-wrap items-start gap-3 border-b px-5 py-4 sm:px-6">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange print:hidden">
                    <Truck className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold">{tripTitle(trip)}</h2>
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {showDate && `${formatDayLong(trip.date)} · `}
                        {trip.drivers.map((d) => d.name).join(" → ")}
                    </p>
                </div>
                <TripStatus status={trip.status} />
            </header>

            {/* The trip in six figures */}
            <dl className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6">
                <Figure
                    label={t("Put on vehicle")}
                    value={quantities(trip.stock, "total")}
                />
                <Figure
                    label={t("Delivered")}
                    value={quantities(trip.stock, "delivered")}
                    hint={t(":done of :all orders", {
                        done: totals.deliveries_done,
                        all: totals.deliveries,
                    })}
                />
                <Figure
                    label={t("Left on vehicle")}
                    value={quantities(trip.stock, "left")}
                    warning={trip.stock.some((s) => s.left !== 0)}
                />
                <Figure label={t("Sales")} value={formatRupees(totals.sales)} />
                <Figure
                    label={t("Received")}
                    value={formatRupees(totals.received)}
                    hint={t("Cash :cash", {
                        cash: formatRupees(totals.received_cash),
                    })}
                    strong
                />
                <Figure
                    label={t("Customers still to pay")}
                    value={formatRupees(totals.outstanding)}
                    critical={totals.outstanding > 0}
                />
            </dl>

            {/* Who drove, and the cash each one holds */}
            <ul className="divide-y border-b">
                {trip.drivers.map((d) => {
                    const handed = handedIn(settlement, d.id, 0);
                    const diff = handed - d.received_cash;

                    return (
                        <li
                            key={d.trip_id}
                            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm sm:px-6"
                        >
                            <span className="flex min-w-0 flex-1 basis-40 items-center gap-2 font-semibold">
                                <UserRound
                                    className="size-4 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                />
                                {several && (
                                    <span className="text-xs text-muted-foreground tabular-nums">
                                        {d.shift}.
                                    </span>
                                )}
                                <span className="truncate">{d.name}</span>
                            </span>
                            <span className="text-muted-foreground tabular-nums">
                                {t(":done of :all orders", {
                                    done: d.deliveries_done,
                                    all: d.deliveries,
                                })}
                            </span>
                            <span className="tabular-nums">
                                {t("Cash :cash", {
                                    cash: formatRupees(d.received_cash),
                                })}
                            </span>
                            {settled && (
                                <Pill tone={diff < 0 ? "critical" : "good"}>
                                    {diff === 0
                                        ? t("Cash matches")
                                        : diff < 0
                                          ? t("Short :amount", {
                                                amount: formatRupees(-diff),
                                            })
                                          : t("Over :amount", {
                                                amount: formatRupees(diff),
                                            })}
                                </Pill>
                            )}
                        </li>
                    );
                })}
            </ul>

            {collapsible && (
                <div className="px-5 py-2 sm:px-6 print:hidden">
                    <Button
                        variant="ghost"
                        onClick={() => setOpen((o) => !o)}
                        aria-expanded={open}
                        className="h-10 w-full rounded-lg font-semibold"
                    >
                        <ChevronDown
                            className={cn(
                                "transition-transform",
                                open && "rotate-180",
                            )}
                        />
                        {open ? t("Hide details") : t("Show details")}
                    </Button>
                </div>
            )}

            {open && (
                <div className="grid divide-y border-t">
                    <DeliveryTable trip={trip} several={several} />
                    {trip.stock.length > 0 && <StockTable trip={trip} />}
                    {trip.pickups.length > 0 && (
                        <PickupTable trip={trip} several={several} />
                    )}
                </div>
            )}
        </Panel>
    );
}

function Figure({
    label,
    value,
    hint,
    strong,
    critical,
    warning,
}: {
    label: string;
    value: string;
    hint?: string;
    strong?: boolean;
    critical?: boolean;
    warning?: boolean;
}) {
    return (
        <div className="bg-card px-4 py-3">
            <dt className="text-xs font-medium text-muted-foreground">
                {label}
            </dt>
            <dd
                className={cn(
                    "mt-0.5 font-bold tabular-nums",
                    strong && "text-primary",
                    critical && "text-status-critical-text",
                    warning && "text-status-warning-text",
                )}
            >
                {value}
            </dd>
            {hint && (
                <dd className="text-xs text-muted-foreground tabular-nums">
                    {hint}
                </dd>
            )}
        </div>
    );
}

function SubHeading({ children }: { children: ReactNode }) {
    return (
        <h3 className="px-5 pt-4 pb-2 text-sm font-bold sm:px-6">{children}</h3>
    );
}

function DeliveryTable({ trip, several }: { trip: TripDay; several: boolean }) {
    return (
        <div>
            <SubHeading>{t("Delivered to customers")}</SubHeading>
            {trip.deliveries.length === 0 ? (
                <Empty>{t("No orders on this trip.")}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className={tableClass}>
                        <thead className={theadClass}>
                            <tr>
                                <th className={th}>{t("Customer")}</th>
                                {several && (
                                    <th className={th}>{t("Driver")}</th>
                                )}
                                <th className={th}>{t("Delivered")}</th>
                                <th className={th}>{t("Status")}</th>
                                <th className={cn(th, num)}>{t("Bill")}</th>
                                <th className={cn(th, num)}>{t("Received")}</th>
                                <th className={cn(th, num)}>
                                    {t("Still to pay")}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {trip.deliveries.map((d) => (
                                <tr key={d.order_id}>
                                    <td className={td}>
                                        <span className="font-semibold">
                                            {d.customer}
                                        </span>
                                        <span className="block text-xs text-muted-foreground">
                                            {d.number}
                                            {d.area && ` · ${d.area}`}
                                        </span>
                                        <SplitPill split={d.split} />
                                        <SplitNote
                                            order={d}
                                            className="mt-1 max-w-sm"
                                        />
                                    </td>
                                    {several && (
                                        <td
                                            className={cn(
                                                td,
                                                "whitespace-nowrap",
                                            )}
                                        >
                                            {d.driver}
                                        </td>
                                    )}
                                    <td className={td}>
                                        <ul className="grid gap-1">
                                            {d.items.map((item, i) => (
                                                <li
                                                    key={i}
                                                    className="flex flex-wrap items-center gap-x-2 gap-y-1"
                                                >
                                                    <TypeBadge
                                                        type={item.poultry_type}
                                                        iconOnly
                                                    />
                                                    <span className="font-semibold whitespace-nowrap tabular-nums">
                                                        {formatQty(
                                                            item.poultry_type,
                                                            item.quantity,
                                                        )}
                                                    </span>
                                                    {item.rate !== null && (
                                                        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                            @{" "}
                                                            {formatTradeRate(item.poultry_type, item.rate)}
                                                        </span>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    </td>
                                    <td className={td}>
                                        <OrderStatusPill status={d.status} />
                                    </td>
                                    <td className={cn(td, num, "font-bold")}>
                                        <Money value={d.total} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money value={d.received} />
                                        {d.received > 0 &&
                                            d.received !== d.received_cash && (
                                                <span className="block text-xs text-muted-foreground">
                                                    {t("Cash :amount", {
                                                        amount: formatRupees(
                                                            d.received_cash,
                                                        ),
                                                    })}
                                                </span>
                                            )}
                                    </td>
                                    <td className={cn(td, num)}>
                                        <Money
                                            value={d.outstanding}
                                            tone="owed"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="border-t font-bold">
                            <tr>
                                <td className={td} colSpan={several ? 4 : 3}>
                                    {t("Total")}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(trip.totals.sales)}
                                </td>
                                <td className={cn(td, num)}>
                                    {formatRupees(trip.totals.received)}
                                </td>
                                <td className={cn(td, num)}>
                                    <Money
                                        value={trip.totals.outstanding}
                                        tone="owed"
                                    />
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}

/** Birds on the vehicle for the whole trip: in, out and still on it. */
function StockTable({ trip }: { trip: TripDay }) {
    const moved = trip.stock.some((s) => s.moved !== 0);

    return (
        <div className="pb-2">
            <SubHeading>{t("Birds on the vehicle")}</SubHeading>
            <div className="overflow-x-auto">
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t("Type")}</th>
                            <th className={cn(th, num)}>{t("Picked up")}</th>
                            <th className={cn(th, num)}>
                                {t("From warehouse")}
                            </th>
                            {moved && (
                                <th className={cn(th, num)}>
                                    {t("Other vehicles")}
                                </th>
                            )}
                            <th className={cn(th, num)}>
                                {t("Put on vehicle")}
                            </th>
                            <th className={cn(th, num)}>{t("Delivered")}</th>
                            <th className={cn(th, num)}>{t("Returned")}</th>
                            <th className={cn(th, num)}>{t("Own loss")}</th>
                            <th className={cn(th, num)}>
                                {t("Left on vehicle")}
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {trip.stock.map((s) => {
                            const q = (v: number) =>
                                v === 0 ? "—" : formatQty(s.poultry_type, v);

                            return (
                                <tr key={s.poultry_type}>
                                    <td className={td}>
                                        <TypeBadge type={s.poultry_type} />
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.collected)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.loaded)}
                                    </td>
                                    {moved && (
                                        <td className={cn(td, num)}>
                                            {s.moved > 0 && "+"}
                                            {q(s.moved)}
                                        </td>
                                    )}
                                    <td
                                        className={cn(td, num, "font-semibold")}
                                    >
                                        {q(s.total)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.delivered)}
                                    </td>
                                    <td className={cn(td, num)}>
                                        {q(s.returned)}
                                    </td>
                                    <td
                                        className={cn(
                                            td,
                                            num,
                                            s.lost > 0 &&
                                                "font-semibold text-status-critical-text",
                                        )}
                                    >
                                        {q(s.lost)}
                                    </td>
                                    <td
                                        className={cn(
                                            td,
                                            num,
                                            "font-bold",
                                            s.left !== 0 &&
                                                "text-status-warning-text",
                                        )}
                                    >
                                        {q(s.left)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function PickupTable({ trip, several }: { trip: TripDay; several: boolean }) {
    return (
        <div>
            <SubHeading>{t("Picked up from vendors")}</SubHeading>
            <div className="overflow-x-auto">
                <table className={tableClass}>
                    <thead className={theadClass}>
                        <tr>
                            <th className={th}>{t("Vendor")}</th>
                            {several && <th className={th}>{t("Driver")}</th>}
                            <th className={th}>{t("Type")}</th>
                            <th className={cn(th, num)}>{t("Planned")}</th>
                            <th className={cn(th, num)}>{t("Picked up")}</th>
                            <th className={cn(th, num)}>{t("Rate")}</th>
                            <th className={cn(th, num)}>{t("Amount")}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {trip.pickups.map((p) => (
                            <tr key={p.id}>
                                <td className={cn(td, "font-semibold")}>
                                    {p.vendor}
                                    {p.on_guarantee && (
                                        <Pill tone="warning" className="ms-2">
                                            {p.guarantee_open
                                                ? t("Guarantee not finished")
                                                : t("On guarantee")}
                                        </Pill>
                                    )}
                                </td>
                                {several && (
                                    <td className={cn(td, "whitespace-nowrap")}>
                                        {p.driver}
                                    </td>
                                )}
                                <td className={td}>
                                    <TypeBadge type={p.poultry_type} />
                                </td>
                                <td
                                    className={cn(
                                        td,
                                        num,
                                        "text-muted-foreground",
                                    )}
                                >
                                    {formatQty(
                                        p.poultry_type,
                                        p.planned_quantity,
                                    )}
                                </td>
                                <td className={cn(td, num)}>
                                    {p.collected ? (
                                        <span className="font-semibold">
                                            {formatQty(
                                                p.poultry_type,
                                                p.quantity,
                                            )}
                                        </span>
                                    ) : (
                                        <Pill tone="warning">
                                            {t("Not picked up")}
                                        </Pill>
                                    )}
                                </td>
                                <td className={cn(td, num)}>
                                    {p.rate === null
                                        ? "—"
                                        : formatTradeRate(p.poultry_type, p.rate) +
                                          rateSuffix(p.poultry_type)}
                                </td>
                                <td className={cn(td, num, "font-bold")}>
                                    <Money value={p.amount} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="border-t font-bold">
                        <tr>
                            <td className={td} colSpan={several ? 6 : 5}>
                                {t("Total")}
                            </td>
                            <td className={cn(td, num)}>
                                {formatRupees(trip.totals.vendor_amount)}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
