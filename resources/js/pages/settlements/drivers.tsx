import { Link } from "@inertiajs/react";
import { Truck, UserRound } from "lucide-react";
import { useState } from "react";
import SettlementController from "@/actions/App/Http/Controllers/SettlementController";
import {
    DateNav,
    EmptyState,
    Field,
    FormDialog,
    moneyInputClass,
    Page,
    RupeePrefix,
} from "@/components/app";
import { PRINT_CSS } from "@/components/reports/print-css";
import {
    Money,
    PrintHeading,
    SettlementBar,
    Tiles,
} from "@/components/settlements/settlement-ui";
import {
    handedIn,
    TripReportCard,
    tripTitle,
} from "@/components/settlements/trip-report";
import type {
    DriverDay,
    DriverReport,
    Settlement,
    SettlementPageProps,
} from "@/components/settlements/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatRupees } from "@/lib/format";
import { t } from "@/lib/i18n";
import { index as assignmentsIndex } from "@/routes/assignments";
import { drivers as driversRoute } from "@/routes/settlements";

type Props = SettlementPageProps<DriverReport>;

/**
 * Driver settlement for one day: per driver, what they picked up from the
 * vendors, what they delivered to each customer, the money they took and
 * what is still owed. Settling records the cash each driver handed in.
 */
export default function DriverSettlement({
    report,
    settlement,
    changed,
    ...nav
}: Props) {
    const [settling, setSettling] = useState(false);
    const { drivers, totals } = report;
    // Which trip each driver was on, for the settle dialog.
    const tripOf = (tripId: number) =>
        report.trips.find((trip) =>
            trip.drivers.some((d) => d.trip_id === tripId),
        );
    const settled = settlement?.settled ?? false;
    const handedTotal = settled
        ? drivers.reduce(
              (sum, d) => sum + handedIn(settlement, d.driver.id, 0),
              0,
          )
        : null;

    return (
        <Page
            eyebrow={t("Settlement")}
            title={t("Driver settlement")}
            description={t(
                "Each trip of the day: what went on the vehicle, what every customer got, what is left on it, and the cash each driver took.",
            )}
        >
            <style>{PRINT_CSS}</style>
            <PrintHeading title={t("Driver settlement")} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(date) => driversRoute.url({ query: { date } })}
                />
            </div>

            <SettlementBar
                kind="driver"
                date={nav.date}
                settlement={settlement}
                changed={changed}
                canSettle={drivers.length > 0}
                nothingMessage={t("No driver worked on this day.")}
                onSettle={() => setSettling(true)}
            />

            {drivers.length === 0 ? (
                <EmptyState
                    icon={Truck}
                    title={t("No drivers on this day")}
                    description={t(
                        "Drivers show here once they are given a vehicle for the day.",
                    )}
                    action={
                        <Button
                            asChild
                            variant="outline"
                            className="rounded-xl"
                        >
                            <Link href={assignmentsIndex()}>
                                {t("Today's drivers")}
                            </Link>
                        </Button>
                    }
                />
            ) : (
                <>
                    <Tiles
                        items={[
                            {
                                label: t("Picked up from vendors"),
                                value: formatRupees(totals.vendor_amount),
                                hint: t(":done of :all pickups", {
                                    done: totals.pickups_done,
                                    all: totals.pickups,
                                }),
                            },
                            {
                                label: t("Delivered to customers"),
                                value: formatRupees(totals.sales),
                                hint: t(":done of :all orders", {
                                    done: totals.deliveries_done,
                                    all: totals.deliveries,
                                }),
                            },
                            {
                                label: t("Money drivers received"),
                                value: formatRupees(totals.received),
                                hint:
                                    handedTotal === null
                                        ? t("Cash :cash", {
                                              cash: formatRupees(
                                                  totals.received_cash,
                                              ),
                                          })
                                        : t("Cash handed in :amount", {
                                              amount: formatRupees(handedTotal),
                                          }),
                                tone: "brand",
                            },
                            {
                                label: t("Customers still to pay"),
                                value: formatRupees(totals.outstanding),
                                tone:
                                    totals.outstanding > 0
                                        ? "critical"
                                        : undefined,
                            },
                        ]}
                    />

                    {report.trips.map((trip) => (
                        <TripReportCard
                            key={trip.key}
                            trip={trip}
                            settlement={settlement}
                        />
                    ))}
                </>
            )}

            <SettleDialog
                open={settling}
                onOpenChange={setSettling}
                date={nav.date}
                drivers={drivers}
                settlement={settlement}
                tripLabel={(tripId) => {
                    const trip = tripOf(tripId);

                    return trip ? tripTitle(trip) : null;
                }}
            />
        </Page>
    );
}

/**
 * Settle the day: how much cash each driver handed in. Starts at what they
 * took in cash (or the amounts saved last time, after an unsettle).
 */
function SettleDialog({
    open,
    onOpenChange,
    date,
    drivers,
    settlement,
    tripLabel,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    date: string;
    drivers: DriverDay[];
    settlement: Settlement | null;
    tripLabel: (tripId: number) => string | null;
}) {
    const initial = () =>
        Object.fromEntries(
            drivers.map((d) => [
                d.driver.id,
                String(
                    handedIn(settlement, d.driver.id, d.totals.received_cash),
                ),
            ]),
        );
    const [amounts, setAmounts] = useState<Record<string, string>>(initial);
    const [openedFor, setOpenedFor] = useState(open);

    // Start again from the saved figures each time the dialog opens.
    if (open !== openedFor) {
        setOpenedFor(open);

        if (open) {
            setAmounts(initial());
        }
    }

    const expected = drivers.reduce((s, d) => s + d.totals.received_cash, 0);
    const handed = drivers.reduce(
        (s, d) => s + (Number(amounts[d.driver.id]) || 0),
        0,
    );

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t("Settle drivers for the day")}
            description={t(
                "Enter the cash each driver handed in. It starts at the cash they took from customers.",
            )}
            action={SettlementController.settle.form("driver")}
            submitLabel={t("Settle this day")}
            wide
        >
            {(errors) => (
                <>
                    <input type="hidden" name="date" value={date} />

                    <ul className="grid gap-3">
                        {drivers.map((d) => {
                            const id = String(d.driver.id);
                            const diff =
                                (Number(amounts[id]) || 0) -
                                d.totals.received_cash;

                            return (
                                <li
                                    key={id}
                                    className="grid items-end gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_12rem]"
                                >
                                    <div className="min-w-0">
                                        <p className="flex items-center gap-2 font-bold">
                                            <UserRound
                                                className="size-4 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                            {d.driver.name}
                                        </p>
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            {tripLabel(d.trip_id) ??
                                                d.vehicle.plate_number}
                                        </p>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            {t("Took :amount in cash", {
                                                amount: formatRupees(
                                                    d.totals.received_cash,
                                                ),
                                            })}
                                            {diff !== 0 && (
                                                <>
                                                    {" · "}
                                                    <Money
                                                        value={diff}
                                                        tone="diff"
                                                    />{" "}
                                                    {diff < 0
                                                        ? t("short")
                                                        : t("over")}
                                                </>
                                            )}
                                        </p>
                                    </div>
                                    <Field
                                        label={t("Cash handed in")}
                                        htmlFor={`handover-${id}`}
                                        error={errors[`handovers.${id}`]}
                                    >
                                        <div className="relative">
                                            <RupeePrefix />
                                            <Input
                                                id={`handover-${id}`}
                                                name={`handovers[${id}]`}
                                                type="number"
                                                inputMode="decimal"
                                                min="0"
                                                step="any"
                                                value={amounts[id] ?? ""}
                                                onChange={(e) =>
                                                    setAmounts((a) => ({
                                                        ...a,
                                                        [id]: e.target.value,
                                                    }))
                                                }
                                                className={moneyInputClass}
                                            />
                                        </div>
                                    </Field>
                                </li>
                            );
                        })}
                    </ul>

                    <dl className="grid grid-cols-3 divide-x overflow-hidden rounded-xl bg-muted text-center rtl:divide-x-reverse">
                        <div className="p-3">
                            <dt className="text-xs text-muted-foreground">
                                {t("Cash taken")}
                            </dt>
                            <dd className="font-bold tabular-nums">
                                {formatRupees(expected)}
                            </dd>
                        </div>
                        <div className="p-3">
                            <dt className="text-xs text-muted-foreground">
                                {t("Handed in")}
                            </dt>
                            <dd className="font-bold tabular-nums">
                                {formatRupees(handed)}
                            </dd>
                        </div>
                        <div className="p-3">
                            <dt className="text-xs text-muted-foreground">
                                {t("Difference")}
                            </dt>
                            <dd className="font-bold">
                                <Money value={handed - expected} tone="diff" />
                            </dd>
                        </div>
                    </dl>

                    <Field
                        label={t("Note")}
                        htmlFor="settle-note"
                        error={errors.note}
                        optional
                    >
                        <Textarea
                            id="settle-note"
                            name="note"
                            rows={2}
                            maxLength={1000}
                            defaultValue={settlement?.note ?? ""}
                            placeholder={t(
                                "e.g. Bilal will bring the Rs 500 short tomorrow",
                            )}
                        />
                    </Field>
                    {errors.date && (
                        <p className="text-sm text-destructive">
                            {errors.date}
                        </p>
                    )}
                </>
            )}
        </FormDialog>
    );
}

DriverSettlement.layout = {
    breadcrumbs: [{ title: t("Driver settlement"), href: driversRoute() }],
};
