import { Link, router } from "@inertiajs/react";
import { ArrowRight, Printer, Truck } from "lucide-react";
import { EmptyState, Page } from "@/components/app";
import { PRINT_CSS } from "@/components/reports/print-css";
import { PrintDate } from "@/components/reports/print-date";
import { rangeLabel } from "@/components/reports/types";
import { Tiles } from "@/components/settlements/settlement-ui";
import { TripReportCard } from "@/components/settlements/trip-report";
import type { TripDay, TripsPageProps } from "@/components/settlements/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, formatDayLong, formatRupees } from "@/lib/format";
import { t } from "@/lib/i18n";
import { index as assignmentsIndex } from "@/routes/assignments";
import { trips as tripsRoute } from "@/routes/settlements";

/**
 * Every trip over the chosen days. A trip is one vehicle on one day with
 * all the drivers who took it out: what went on it, what each customer got,
 * what is left on it and the money taken.
 */
export default function Trips({
    filters,
    today,
    trips,
    totals,
}: TripsPageProps) {
    const go = (from: string, to: string) =>
        router.get(
            tripsRoute.url({ query: { from, to: to < from ? from : to } }),
            {},
            { preserveScroll: true },
        );

    // Monday to Sunday of this week.
    const weekday = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
    const weekStart = addDays(today, -weekday);

    const quick: { label: string; from: string; to: string }[] = [
        {
            label: t("Yesterday"),
            from: addDays(today, -1),
            to: addDays(today, -1),
        },
        { label: t("Today"), from: today, to: today },
        {
            label: t("Tomorrow"),
            from: addDays(today, 1),
            to: addDays(today, 1),
        },
        { label: t("This week"), from: weekStart, to: addDays(weekStart, 6) },
        { label: t("Last 7 days"), from: addDays(today, -6), to: today },
    ];

    // Trips arrive newest day first; keep that order per day.
    const days = trips.reduce<{ date: string; trips: TripDay[] }[]>(
        (all, trip) => {
            const last = all[all.length - 1];

            if (last?.date === trip.date) {
                last.trips.push(trip);
            } else {
                all.push({ date: trip.date, trips: [trip] });
            }

            return all;
        },
        [],
    );

    return (
        <Page
            eyebrow={t("Settlement")}
            title={t("Trip report")}
            description={t(
                "Each trip is one vehicle with all its drivers: what went on it, what every customer got, what is left on it and the money taken.",
            )}
            actions={
                trips.length > 0 && (
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl px-4 font-semibold print:hidden"
                    >
                        <Printer />
                        {t("Print")}
                    </Button>
                )
            }
        >
            <style>{PRINT_CSS}</style>
            <PrintDate from={filters.from} to={filters.to} />
            <p className="hidden text-lg font-bold print:block">
                {t("Abbasi Poultry Supply · :print_title", {
                    print_title: t("Trip report"),
                })}{" "}
                · {rangeLabel(filters.from, filters.to)}
            </p>

            {/* Which days */}
            <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:p-5 print:hidden">
                <div className="flex flex-wrap gap-2">
                    {quick.map((q) => {
                        const active =
                            q.from === filters.from && q.to === filters.to;

                        return (
                            <Button
                                key={q.label}
                                variant={active ? "default" : "outline"}
                                onClick={() => go(q.from, q.to)}
                                aria-pressed={active}
                                className="h-10 rounded-xl px-4 font-semibold"
                            >
                                {q.label}
                            </Button>
                        );
                    })}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold text-muted-foreground">
                        {t("From")}
                        <Input
                            type="date"
                            value={filters.from}
                            required
                            onChange={(e) =>
                                e.target.value && go(e.target.value, filters.to)
                            }
                            className="h-11 rounded-xl text-foreground"
                        />
                    </label>
                    <ArrowRight
                        className="mb-3.5 hidden size-4 shrink-0 text-muted-foreground sm:block rtl:rotate-180"
                        aria-hidden="true"
                    />
                    <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold text-muted-foreground">
                        {t("To")}
                        <Input
                            type="date"
                            value={filters.to}
                            min={filters.from}
                            required
                            onChange={(e) =>
                                e.target.value &&
                                go(filters.from, e.target.value)
                            }
                            className="h-11 rounded-xl text-foreground"
                        />
                    </label>
                </div>
            </div>

            {trips.length === 0 ? (
                <EmptyState
                    icon={Truck}
                    title={t("No trips on these days")}
                    description={t(
                        "Trips are made on the Trips & drivers page: pick a vehicle and its drivers.",
                    )}
                    action={
                        <Button
                            asChild
                            variant="outline"
                            className="rounded-xl"
                        >
                            <Link
                                href={assignmentsIndex.url({
                                    query: { date: filters.from },
                                })}
                            >
                                {t("Trips & drivers")}
                            </Link>
                        </Button>
                    }
                />
            ) : (
                <>
                    <Tiles
                        items={[
                            {
                                label: t("Trips"),
                                value: String(trips.length),
                                hint: rangeLabel(filters.from, filters.to),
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
                                hint: t("Cash :cash", {
                                    cash: formatRupees(totals.received_cash),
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

                    {days.map((day) => (
                        <section key={day.date} className="grid gap-3">
                            <h2 className="flex items-center gap-2 text-lg font-bold">
                                {formatDayLong(day.date)}
                                {day.date === today && (
                                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">
                                        {t("Today")}
                                    </span>
                                )}
                                <Link
                                    href={assignmentsIndex.url({
                                        query: { date: day.date },
                                    })}
                                    className="ms-auto text-sm font-semibold text-primary underline-offset-2 hover:underline print:hidden"
                                >
                                    {t("Open trips & drivers")}
                                </Link>
                            </h2>
                            {day.trips.map((trip) => (
                                <TripReportCard
                                    key={trip.key}
                                    trip={trip}
                                    collapsible={trips.length > 1}
                                />
                            ))}
                        </section>
                    ))}
                </>
            )}
        </Page>
    );
}

Trips.layout = {
    breadcrumbs: [{ title: t("Trip report"), href: tripsRoute() }],
};
