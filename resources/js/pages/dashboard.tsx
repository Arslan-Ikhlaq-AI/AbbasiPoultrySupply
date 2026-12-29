import { Link, usePage } from "@inertiajs/react";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
    AlertTriangle,
    ArrowRight,
    Check,
    ClipboardCheck,
    ClipboardList,
    HandCoins,
    Plus,
    Send,
    ShoppingCart,
    TrendingDown,
    Truck,
    Wallet,
    Warehouse,
} from "lucide-react";
import {
    EmptyState,
    OrderStatusPill,
    Page,
    Pill,
    TypeBadge,
} from "@/components/app";
import { Panel, PanelHeader } from "@/components/dashboard/panel";
import { MoneyAccounts } from "@/components/money/money-accounts";
import type { Accounts } from "@/components/money/types";
import { CashSummary } from "@/components/reports/cash-summary";
import type { DayCash } from "@/components/reports/cash-summary";
import { RateHistoryDialog } from "@/components/dashboard/rate-history-dialog";
import type { RateHistory } from "@/components/dashboard/rate-history-dialog";
import { StatCard } from "@/components/dashboard/stat-card";
import { TodaySetup } from "@/components/dashboard/today-setup";
import type { Setup } from "@/components/dashboard/today-setup";
import { Button } from "@/components/ui/button";
import { formatDayLong, formatRupees } from "@/lib/format";
import { t } from "@/lib/i18n";
import { formatQty, formatTradeRate, POULTRY, rateSuffix } from "@/lib/poultry";
import type { PoultryType } from "@/lib/poultry";
import { cn } from "@/lib/utils";
import { dashboard } from "@/routes";
import { index as assignmentsIndex } from "@/routes/assignments";
import { create as orderCreate, index as ordersIndex } from "@/routes/orders";
import { index as paymentsIndex } from "@/routes/payments";
import { index as purchasePlanIndex } from "@/routes/purchase-plan";
import { index as ratesIndex } from "@/routes/rates";
import { index as warehouseIndex } from "@/routes/warehouse";
import type { Order, Trip } from "@/types/app";

type Step = {
    key: string;
    title: string;
    detail: string;
    done: boolean;
    href: string;
};

type Props = {
    date: string;
    rates: {
        poultry_type: PoultryType;
        count: number;
        best: { rate: number; vendor: string } | null;
        selling_rate: number | null;
    }[];
    plan: {
        status: "draft" | "confirmed" | null;
        /** Every pickup still to collect is on a driver's phone. */
        sent: boolean;
        /** Pickups still without a driver or a rate, so no driver has them. */
        waiting: number;
        pickups: number;
        collected: number;
        estimated_cost: number;
        types: {
            poultry_type: PoultryType;
            ordered: number;
            planned: number;
            collected: number;
        }[];
    };
    orders: {
        total: number;
        needs_confirmation: number;
        open: number;
        unassigned: number;
        not_sent: number;
        delivered: number;
        failed: number;
    };
    pending_deliveries: Order[];
    trips: (Trip & {
        orders: number;
        delivered: number;
        pickups: number;
        collected: number;
    })[];
    money: {
        sales_today: number;
        purchases_today: number;
        collected_today: number;
        collected_at_delivery: number;
        outstanding: number;
        customers_owing: number;
        vendor_payable: number;
        stock_value: number;
    };
    stock: { poultry_type: PoultryType; warehouse: number; vehicle: number }[];
    steps: Step[];
    alerts: { level: "warning" | "critical"; message: string; href: string }[];
    setup: Setup;
    /** Previous amount + today's profit = what we have now. */
    balance: DayCash;
    accounts: Accounts;
    /** Only sent when "Rate history" is opened. */
    rate_history?: RateHistory;
};

const stepIcons: Record<string, LucideIcon> = {
    rates: TrendingDown,
    orders: ClipboardList,
    plan: ClipboardCheck,
    assign: Truck,
    deliver: Send,
    collect: HandCoins,
    stock: Warehouse,
};

function greeting(): string {
    const hour = new Date().getHours();

    if (hour < 12) {
        return t("Good morning");
    }

    return hour < 17 ? t("Good afternoon") : t("Good evening");
}

/** A thin bar: how much of `total` is done. */
function Progress({ done, total }: { done: number; total: number }) {
    const percent = total > 0 ? Math.min(100, (done / total) * 100) : 0;

    return (
        <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={Math.round(percent)}
            aria-valuemin={0}
            aria-valuemax={100}
        >
            <div
                className={cn(
                    "h-full rounded-full",
                    percent >= 100 ? "bg-status-good" : "bg-brand-orange",
                )}
                style={{ width: `${percent}%` }}
            />
        </div>
    );
}

export default function Dashboard({
    date,
    rates,
    plan,
    orders,
    pending_deliveries: pending,
    trips,
    money,
    stock,
    steps,
    alerts,
    setup,
    balance,
    accounts,
    rate_history: rateHistory,
}: Props) {
    const { auth } = usePage().props;
    const firstName = auth.user.name.split(" ")[0];
    const next = steps.find((step) => !step.done);
    const canWork = auth.can.operations;
    const [showHistory, setShowHistory] = useState(false);

    return (
        <Page
            eyebrow={formatDayLong(date)}
            title={t(":greeting, :name", {
                greeting: greeting(),
                name: firstName,
            })}
            description={t("What is happening today, and what to do next.")}
            actions={
                canWork && (
                    <Button
                        asChild
                        className="h-12 rounded-xl px-5 text-base font-bold shadow-md shadow-primary/20"
                    >
                        <Link href={orderCreate()}>
                            <Plus />
                            {t("New order")}
                        </Link>
                    </Button>
                )
            }
        >
            {/* Start the day: today's selling rate and today's trips */}
            <TodaySetup
                date={date}
                setup={setup}
                canEdit={canWork}
                onShowHistory={() => setShowHistory(true)}
            />
            <RateHistoryDialog
                open={showHistory}
                onOpenChange={setShowHistory}
                history={rateHistory}
                today={date}
            />

            {/* Things that need attention */}
            {alerts.length > 0 && (
                <ul className="grid gap-2">
                    {alerts.map((alert) => (
                        <li key={alert.message}>
                            <Link
                                href={alert.href}
                                className={cn(
                                    "flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors",
                                    alert.level === "critical"
                                        ? "border-status-critical/30 bg-status-critical/10 text-status-critical-text hover:bg-status-critical/15"
                                        : "border-status-warning/40 bg-status-warning/15 text-status-warning-text hover:bg-status-warning/25",
                                )}
                            >
                                <AlertTriangle className="size-5 shrink-0" />
                                <span className="flex-1">{alert.message}</span>
                                <ArrowRight className="size-4 shrink-0" />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}

            {/* The working day, step by step */}
            {canWork && (
                <Panel>
                    <PanelHeader
                        title={t("Today's steps")}
                        description={
                            next
                                ? t("Next: :title.", {
                                      title: next.title.toLowerCase(),
                                  })
                                : t("Everything for today is done.")
                        }
                    />
                    <ol className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-4 xl:grid-cols-7">
                        {steps.map((step, i) => {
                            const Icon = stepIcons[step.key] ?? ClipboardList;
                            const isNext = step.key === next?.key;

                            return (
                                <li key={step.key}>
                                    <Link
                                        href={step.href}
                                        className={cn(
                                            "flex h-full flex-col gap-2 rounded-xl border-2 p-3 transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                                            step.done &&
                                                "border-status-good/30 bg-status-good/[0.06] hover:bg-status-good/10",
                                            isNext &&
                                                "border-brand-orange bg-brand-orange/[0.07] hover:bg-brand-orange/10",
                                            !step.done &&
                                                !isNext &&
                                                "border-border bg-card hover:bg-muted",
                                        )}
                                    >
                                        <span className="flex items-center justify-between">
                                            <span
                                                className={cn(
                                                    "flex size-9 items-center justify-center rounded-full text-sm font-bold",
                                                    step.done
                                                        ? "bg-status-good text-white"
                                                        : isNext
                                                          ? "bg-brand-orange text-white"
                                                          : "bg-muted text-muted-foreground",
                                                )}
                                            >
                                                {step.done ? (
                                                    <Check className="size-5" />
                                                ) : (
                                                    i + 1
                                                )}
                                            </span>
                                            <Icon
                                                className="size-5 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <span className="text-sm leading-tight font-bold">
                                            {step.title}
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                            {step.detail}
                                        </span>
                                        {isNext && (
                                            <span className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-brand-orange">
                                                {t("Do this now")}
                                                <ArrowRight className="size-3.5" />
                                            </span>
                                        )}
                                    </Link>
                                </li>
                            );
                        })}
                    </ol>
                </Panel>
            )}

            {/* Money */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    featured
                    label={t("Sold today")}
                    value={formatRupees(money.sales_today)}
                    icon={ShoppingCart}
                    footnote={t("Bought today: :purchases_today", {
                        purchases_today: formatRupees(money.purchases_today),
                    })}
                />
                <StatCard
                    label={t("Money received today")}
                    value={formatRupees(money.collected_today)}
                    icon={HandCoins}
                    footnote={t(
                        ":collected_at_delivery by drivers at delivery",
                        {
                            collected_at_delivery: formatRupees(
                                money.collected_at_delivery,
                            ),
                        },
                    )}
                />
                <StatCard
                    label={t("Receivable from customers")}
                    value={formatRupees(money.outstanding)}
                    icon={Wallet}
                    footnote={
                        money.customers_owing === 1
                            ? t(
                                  ":customers_owing customer · payable to vendors :vendor_payable",
                                  {
                                      customers_owing: money.customers_owing,
                                      vendor_payable: formatRupees(
                                          money.vendor_payable,
                                      ),
                                  },
                              )
                            : t(
                                  ":customers_owing customers · payable to vendors :vendor_payable",
                                  {
                                      customers_owing: money.customers_owing,
                                      vendor_payable: formatRupees(
                                          money.vendor_payable,
                                      ),
                                  },
                              )
                    }
                />
                <StatCard
                    label={t("Stock value")}
                    value={formatRupees(money.stock_value)}
                    icon={Warehouse}
                    footnote={t("At the last buying rate")}
                />
            </div>

            {auth.can.reports && (
                <>
                    <CashSummary balance={balance} today={date} />
                    <MoneyAccounts
                        accounts={accounts}
                        total={balance.total}
                        date={date}
                        today={date}
                        canMove
                    />
                </>
            )}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                {/* Today's vendor rates */}
                <Panel>
                    <PanelHeader
                        title={t("Vendor rates today")}
                        description={t(
                            "Cheapest vendor rate settling today and our selling rate.",
                        )}
                        action={
                            canWork && (
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="rounded-lg"
                                >
                                    <Link
                                        href={ratesIndex.url({
                                            query: { by: "settlement" },
                                        })}
                                    >
                                        {t("Open")}
                                    </Link>
                                </Button>
                            )
                        }
                    />
                    <ul className="grid gap-3 p-4 sm:p-6">
                        {rates.map((rate) => (
                            <li
                                key={rate.poultry_type}
                                className="flex items-center gap-3 rounded-xl border p-3"
                            >
                                <TypeBadge type={rate.poultry_type} />
                                <div className="min-w-0 flex-1">
                                    {rate.best ? (
                                        <>
                                            <p className="text-base leading-tight font-bold tabular-nums">
                                                {formatTradeRate(rate.poultry_type, rate.best.rate)}
                                                <span className="text-xs font-medium text-muted-foreground">
                                                    {rateSuffix(
                                                        rate.poultry_type,
                                                    )}
                                                </span>
                                            </p>
                                            <p className="truncate text-xs text-muted-foreground">
                                                {rate.count === 1
                                                    ? t(
                                                          ":vendor · :count rate",
                                                          {
                                                              vendor: rate.best
                                                                  .vendor,
                                                              count: rate.count,
                                                          },
                                                      )
                                                    : t(
                                                          ":vendor · :count rates",
                                                          {
                                                              vendor: rate.best
                                                                  .vendor,
                                                              count: rate.count,
                                                          },
                                                      )}
                                            </p>
                                        </>
                                    ) : (
                                        <p className="text-sm text-muted-foreground">
                                            {t("No rate yet")}
                                        </p>
                                    )}
                                </div>
                                <div className="text-end">
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">
                                        {t("We sell at")}
                                    </p>
                                    <p className="text-sm font-bold tabular-nums">
                                        {rate.selling_rate === null
                                            ? t("Not set")
                                            : formatTradeRate(rate.poultry_type, rate.selling_rate)}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </Panel>

                {/* Purchase plan */}
                <Panel>
                    <PanelHeader
                        title={t("Purchase plan")}
                        description={
                            plan.pickups === 0
                                ? t("Nothing planned yet.")
                                : t(
                                      ":collected of :pickups pickups collected · about :estimated_cost",
                                      {
                                          collected: plan.collected,
                                          pickups: plan.pickups,
                                          estimated_cost: formatRupees(
                                              plan.estimated_cost,
                                          ),
                                      },
                                  )
                        }
                        action={
                            plan.pickups > 0 && (
                                <Pill
                                    tone={
                                        plan.waiting === 0 ? "good" : "warning"
                                    }
                                >
                                    {plan.waiting === 0
                                        ? t("With the drivers")
                                        : t(
                                              ":count need a driver or a rate",
                                              { count: plan.waiting },
                                          )}
                                </Pill>
                            )
                        }
                    />
                    <ul className="grid gap-4 p-4 sm:p-6">
                        {plan.types.map((type) => (
                            <li
                                key={type.poultry_type}
                                className="grid gap-1.5"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <TypeBadge type={type.poultry_type} />
                                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                                        {t(
                                            "Ordered :ordered · Planned :planned",
                                            {
                                                ordered: formatQty(
                                                    type.poultry_type,
                                                    type.ordered,
                                                ),
                                                planned: formatQty(
                                                    type.poultry_type,
                                                    type.planned,
                                                ),
                                            },
                                        )}
                                    </span>
                                </div>
                                <Progress
                                    done={type.collected}
                                    total={type.planned}
                                />
                                <p className="text-xs text-muted-foreground tabular-nums">
                                    {t("Collected :collected", {
                                        collected: formatQty(
                                            type.poultry_type,
                                            type.collected,
                                        ),
                                    })}
                                </p>
                            </li>
                        ))}
                    </ul>
                    {canWork && (
                        <div className="mt-auto px-4 pb-4 sm:px-6 sm:pb-6">
                            <Button
                                asChild
                                variant="outline"
                                className="h-11 w-full rounded-xl font-semibold"
                            >
                                <Link href={purchasePlanIndex()}>
                                    <ClipboardCheck />
                                    {t("Open purchase plan")}
                                </Link>
                            </Button>
                        </div>
                    )}
                </Panel>

                {/* Warehouse */}
                <Panel>
                    <PanelHeader
                        title={t("Stock")}
                        description={t(
                            "In the warehouse and out with drivers.",
                        )}
                        action={
                            canWork && (
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="rounded-lg"
                                >
                                    <Link href={warehouseIndex()}>
                                        {t("Open")}
                                    </Link>
                                </Button>
                            )
                        }
                    />
                    <ul className="grid gap-3 p-4 sm:p-6">
                        {stock.map((row) => (
                            <li
                                key={row.poultry_type}
                                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-3"
                            >
                                <TypeBadge type={row.poultry_type} />
                                <div className="min-w-24 flex-1">
                                    <p
                                        className={cn(
                                            "text-base leading-tight font-bold tabular-nums",
                                            row.warehouse < 0 &&
                                                "text-status-critical-text",
                                        )}
                                    >
                                        {formatQty(
                                            row.poultry_type,
                                            row.warehouse,
                                        )}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {t("in warehouse")}
                                    </p>
                                </div>
                                {row.vehicle !== 0 && (
                                    <Pill tone="info" icon={Truck}>
                                        {t(":vehicle with drivers", {
                                            vehicle: formatQty(
                                                row.poultry_type,
                                                row.vehicle,
                                            ),
                                        })}
                                    </Pill>
                                )}
                            </li>
                        ))}
                    </ul>
                </Panel>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                {/* Deliveries still to make */}
                <Panel className="xl:col-span-2">
                    <PanelHeader
                        title={t("Still to deliver")}
                        description={
                            orders.total === 1
                                ? t(
                                      ":total order today · :delivered delivered · :open to go:value",
                                      {
                                          total: orders.total,
                                          delivered: orders.delivered,
                                          open: orders.open,
                                          value:
                                              orders.failed > 0
                                                  ? " · " +
                                                    t(":failed failed", {
                                                        failed: orders.failed,
                                                    })
                                                  : "",
                                      },
                                  )
                                : t(
                                      ":total orders today · :delivered delivered · :open to go:value",
                                      {
                                          total: orders.total,
                                          delivered: orders.delivered,
                                          open: orders.open,
                                          value:
                                              orders.failed > 0
                                                  ? " · " +
                                                    t(":failed failed", {
                                                        failed: orders.failed,
                                                    })
                                                  : "",
                                      },
                                  )
                        }
                        action={
                            canWork && (
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="rounded-lg"
                                >
                                    <Link href={ordersIndex()}>
                                        {t("All orders")}
                                    </Link>
                                </Button>
                            )
                        }
                    />
                    {(orders.needs_confirmation > 0 ||
                        orders.unassigned > 0) && (
                        <div className="flex flex-wrap gap-2 px-4 pt-3 sm:px-6">
                            {orders.needs_confirmation > 0 && (
                                <Pill tone="warning" icon={AlertTriangle}>
                                    {t(":needs_confirmation need checking", {
                                        needs_confirmation:
                                            orders.needs_confirmation,
                                    })}
                                </Pill>
                            )}
                            {orders.unassigned > 0 && (
                                <Pill tone="warning" icon={Truck}>
                                    {t(":unassigned without a driver", {
                                        unassigned: orders.unassigned,
                                    })}
                                </Pill>
                            )}
                        </div>
                    )}
                    {pending.length === 0 ? (
                        <EmptyState
                            icon={Check}
                            title={
                                orders.total === 0
                                    ? t("No orders yet today")
                                    : t("Nothing left to deliver")
                            }
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <ul className="mt-3 divide-y border-t">
                            {pending.map((order) => (
                                <li
                                    key={order.id}
                                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
                                >
                                    <div className="min-w-0 flex-1 basis-48">
                                        <p className="truncate font-semibold">
                                            {order.customer?.name}
                                        </p>
                                        <p className="truncate text-xs text-muted-foreground">
                                            {order.items
                                                .map(
                                                    (item) =>
                                                        `${POULTRY[item.poultry_type].label} ${formatQty(item.poultry_type, item.quantity)}`,
                                                )
                                                .join(" · ")}
                                        </p>
                                    </div>
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        {order.trip
                                            ? order.trip.driver.name
                                            : t("No driver yet")}
                                    </span>
                                    <OrderStatusPill status={order.status} />
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                {/* Drivers out today */}
                <Panel>
                    <PanelHeader
                        title={t("Drivers on the road")}
                        description={
                            trips.length === 0
                                ? t("No driver chosen for today.")
                                : trips.length === 1
                                  ? t(":count driver working today.", {
                                        count: trips.length,
                                    })
                                  : t(":count drivers working today.", {
                                        count: trips.length,
                                    })
                        }
                        action={
                            canWork && (
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="rounded-lg"
                                >
                                    <Link href={assignmentsIndex()}>
                                        {t("Open")}
                                    </Link>
                                </Button>
                            )
                        }
                    />
                    {trips.length === 0 ? (
                        <EmptyState
                            icon={Truck}
                            title={t("No drivers yet")}
                            description={t(
                                "Choose who drives which vehicle today.",
                            )}
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <ul className="grid gap-3 p-4 sm:p-6">
                            {trips.map((trip) => (
                                <li
                                    key={trip.id}
                                    className="grid gap-2 rounded-xl border p-3"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="truncate font-bold">
                                            {trip.driver.name}
                                        </p>
                                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
                                            {trip.vehicle.plate_number}
                                        </span>
                                    </div>
                                    <Progress
                                        done={trip.delivered}
                                        total={trip.orders}
                                    />
                                    <p className="text-xs text-muted-foreground tabular-nums">
                                        {t(
                                            ":delivered of :orders delivered · :collected of :pickups collected",
                                            {
                                                delivered: trip.delivered,
                                                orders: trip.orders,
                                                collected: trip.collected,
                                                pickups: trip.pickups,
                                            },
                                        )}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                    {auth.can.payments && (
                        <div className="mt-auto px-4 pb-4 sm:px-6 sm:pb-6">
                            <Button
                                asChild
                                variant="outline"
                                className="h-11 w-full rounded-xl font-semibold"
                            >
                                <Link href={paymentsIndex()}>
                                    <HandCoins />
                                    {t("Collect payments")}
                                </Link>
                            </Button>
                        </div>
                    )}
                </Panel>
            </div>
        </Page>
    );
}

Dashboard.layout = {
    breadcrumbs: [{ title: t("Dashboard"), href: dashboard() }],
};
