import { Link } from "@inertiajs/react";
import type { LucideIcon } from "lucide-react";
import {
    CalendarCheck,
    CheckCircle2,
    ClipboardList,
    MapPin,
    Store,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import DailyRateController from "@/actions/App/Http/Controllers/DailyRateController";
import { EmptyState, Field, FormDialog } from "@/components/app";
import { RateInput } from "@/components/purchasing/rate-input";
import { VendorAvatar } from "@/components/purchasing/vendor-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { addDays, formatDayMedium } from "@/lib/format";
import { t } from "@/lib/i18n";
import { PER_UNIT_LABEL, POULTRY, POULTRY_TYPES } from "@/lib/poultry";
import type { PoultryType } from "@/lib/poultry";
import { cn } from "@/lib/utils";
import { index as vendorsIndex } from "@/routes/vendors";
import type { Farm, VendorOption } from "@/types/app";

export type RateFormValues = {
    /** The rate being changed: replaced if it moves to another settlement day. */
    id?: number;
    vendor_id?: number;
    vendor_name?: string;
    poultry_type?: PoultryType;
    /** Rs per kg / per piece. Set when an existing rate is being changed. */
    rate?: number;
    quantity?: number | null;
    note?: string | null;
    /** The farm saved with the rate being changed. */
    farm?: Farm | null;
    /** The day the vendor gave the rate. */
    rate_date?: string;
    /** The day we buy at it. */
    settlement_date?: string;
};

type FarmFields = { name: string; address: string; phone: string };

const EMPTY_FARM: FarmFields = { name: "", address: "", phone: "" };

function farmFields(farm: Farm | null | undefined): FarmFields {
    return farm
        ? {
              name: farm.name ?? "",
              address: farm.address ?? "",
              phone: farm.phone_display ?? farm.phone ?? "",
          }
        : EMPTY_FARM;
}

/**
 * Enter (or change) one vendor's rate for one day and one poultry type,
 * with the farm the birds are collected from.
 */
export function RateFormDialog({
    open,
    onOpenChange,
    vendors,
    date,
    settlementDate,
    view = "given",
    type,
    initial,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    vendors: VendorOption[];
    /** The rate date for a new rate. */
    date: string;
    /** The settlement date for a new rate; the day after `date` when not given. */
    settlementDate?: string;
    /** The rates page view, so saving comes back to it. */
    view?: "given" | "settlement";
    /** The poultry type the page is showing: the default for a new rate. */
    type: PoultryType;
    /** When vendor_id is set the vendor is fixed (editing or "Enter rate" on a vendor). */
    initial: RateFormValues;
}) {
    const fixedVendor = initial.vendor_id !== undefined;
    const editing = initial.rate !== undefined;
    const noVendors = vendors.length === 0 && !fixedVendor;

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={editing ? t("Change rate") : t("Enter rate")}
            description={t(
                "Saving again for the same vendor, settlement day and type replaces the old rate.",
            )}
            action={DailyRateController.store.form()}
            submitLabel={t("Save rate")}
            formKey={`${initial.id ?? "new"}-${initial.vendor_id ?? "any"}-${date}`}
            canSubmit={!noVendors}
            wide
        >
            {(errors) =>
                noVendors ? (
                    <EmptyState
                        icon={Store}
                        title={t("Add a vendor first")}
                        description={t("Then you can enter their rates.")}
                        action={
                            <Button asChild className="h-11 rounded-xl">
                                <Link href={vendorsIndex()}>
                                    {t("Go to vendors")}
                                </Link>
                            </Button>
                        }
                    />
                ) : (
                    <RateFields
                        vendors={vendors}
                        date={initial.rate_date ?? date}
                        settlementDate={
                            initial.settlement_date ??
                            settlementDate ??
                            addDays(initial.rate_date ?? date, 1)
                        }
                        view={view}
                        type={initial.poultry_type ?? type}
                        initial={initial}
                        errors={errors}
                    />
                )
            }
        </FormDialog>
    );
}

/** Broiler / Breeder / Layer as three cards, each saying what its rate is per. */
function TypeChoice({
    value,
    onChange,
}: {
    value: PoultryType;
    onChange: (type: PoultryType) => void;
}) {
    return (
        <div
            role="radiogroup"
            aria-label={t("Rate for")}
            className="grid grid-cols-3 gap-2 sm:gap-3"
        >
            <input type="hidden" name="poultry_type" value={value} />
            {POULTRY_TYPES.map((info) => {
                const Icon = info.icon;
                const selected = info.value === value;

                return (
                    <button
                        key={info.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChange(info.value)}
                        className={cn(
                            "relative flex min-w-0 flex-col items-start gap-2.5 rounded-xl border bg-card p-3 text-start transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:p-3.5",
                            selected
                                ? "border-primary shadow-sm ring-1 ring-primary"
                                : "hover:border-foreground/20 hover:bg-muted/40",
                        )}
                    >
                        <span
                            className={cn(
                                "flex size-9 items-center justify-center rounded-lg",
                                info.chip,
                            )}
                        >
                            <Icon className="size-[18px]" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 leading-tight">
                            <span className="block truncate text-sm font-bold">
                                {info.label}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {PER_UNIT_LABEL[info.tradeUnit]}
                            </span>
                        </span>
                        {selected && (
                            <CheckCircle2
                                className="absolute end-2.5 top-2.5 size-[18px] text-primary"
                                aria-hidden="true"
                            />
                        )}
                    </button>
                );
            })}
        </div>
    );
}

/** A soft panel with a small heading, grouping related fields. */
function Section({
    icon: Icon,
    title,
    hint,
    children,
}: {
    icon: LucideIcon;
    title: string;
    hint?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="grid gap-4 rounded-2xl border bg-muted/30 p-4 sm:p-5">
            <header className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border bg-card text-muted-foreground">
                    <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h3 className="text-sm font-bold">{title}</h3>
                    {hint && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {hint}
                        </p>
                    )}
                </div>
            </header>
            {children}
        </section>
    );
}

const fieldInput = "h-12 rounded-xl bg-card";

function RateFields({
    vendors,
    date,
    settlementDate: startSettlement,
    view,
    type: startType,
    initial,
    errors,
}: {
    vendors: VendorOption[];
    date: string;
    settlementDate: string;
    view: "given" | "settlement";
    type: PoultryType;
    initial: RateFormValues;
    errors: Record<string, string>;
}) {
    const fixedVendor = initial.vendor_id !== undefined;
    const editing = initial.rate !== undefined;
    const lastFarm = (id: number | undefined) =>
        vendors.find((v) => v.id === id)?.farm ?? null;

    const [type, setType] = useState<PoultryType>(startType);
    const [vendorId, setVendorId] = useState(
        initial.vendor_id ? String(initial.vendor_id) : "",
    );
    // Changing a rate shows its own farm; a new rate starts from the vendor's last farm.
    const startFarm = editing ? initial.farm : lastFarm(initial.vendor_id);
    const [farm, setFarm] = useState<FarmFields>(farmFields(startFarm));
    const [fromLast, setFromLast] = useState(!editing && startFarm !== null);
    const [farmTyped, setFarmTyped] = useState(false);
    const [rateDate, setRateDate] = useState(date);
    const [settlementDate, setSettlementDate] = useState(startSettlement);
    // The settlement day follows the rate date (next day) until the person picks one.
    const [settlementTyped, setSettlementTyped] = useState(
        startSettlement !== addDays(date, 1),
    );

    const changeRateDate = (value: string) => {
        setRateDate(value);

        if (!settlementTyped && value) {
            setSettlementDate(addDays(value, 1));
        }
    };

    const chooseVendor = (id: string) => {
        setVendorId(id);

        // Fill in the vendor's usual farm, unless the person already typed one.
        if (!farmTyped) {
            const found = lastFarm(Number(id));
            setFarm(farmFields(found));
            setFromLast(found !== null);
        }
    };

    const typeFarm = (field: keyof FarmFields, value: string) => {
        setFarm((f) => ({ ...f, [field]: value }));
        setFarmTyped(true);
    };

    const info = POULTRY[type];

    return (
        <>
            <input type="hidden" name="by" value={view} />
            {initial.id !== undefined && (
                <input type="hidden" name="replacing_id" value={initial.id} />
            )}

            {/* Who */}
            {fixedVendor ? (
                <div className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3">
                    <input
                        type="hidden"
                        name="vendor_id"
                        value={initial.vendor_id}
                    />
                    <VendorAvatar name={initial.vendor_name ?? ""} />
                    <div className="min-w-0">
                        <p className="text-xs font-medium text-muted-foreground">
                            {t("Rate from")}
                        </p>
                        <p className="truncate font-bold">
                            {initial.vendor_name}
                        </p>
                    </div>
                </div>
            ) : (
                <Field
                    label={t("Vendor")}
                    htmlFor="rate-vendor"
                    error={errors.vendor_id}
                >
                    <Select
                        name="vendor_id"
                        required
                        value={vendorId}
                        onValueChange={chooseVendor}
                    >
                        <SelectTrigger
                            id="rate-vendor"
                            className="h-12 w-full rounded-xl"
                        >
                            <SelectValue placeholder={t("Choose a vendor")} />
                        </SelectTrigger>
                        <SelectContent>
                            {vendors.map((v) => (
                                <SelectItem key={v.id} value={String(v.id)}>
                                    {v.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
            )}

            {/* What and how much */}
            {editing ? (
                // Changing an existing rate: the type stays what it is.
                <div className="flex items-center gap-3">
                    <input type="hidden" name="poultry_type" value={type} />
                    <span
                        className={cn(
                            "flex size-9 items-center justify-center rounded-lg",
                            info.chip,
                        )}
                    >
                        <info.icon className="size-[18px]" aria-hidden="true" />
                    </span>
                    <div className="leading-tight">
                        <p className="text-sm font-bold">{info.label}</p>
                        <p className="text-xs text-muted-foreground">
                            {PER_UNIT_LABEL[info.tradeUnit]}
                        </p>
                    </div>
                </div>
            ) : (
                <Field label={t("Rate for")} error={errors.poultry_type}>
                    <TypeChoice value={type} onChange={setType} />
                </Field>
            )}

            <Field
                label={t("Today's rate")}
                htmlFor="rate-value"
                error={errors.rate ?? errors.rate_unit}
            >
                <RateInput
                    id="rate-value"
                    type={type}
                    defaultValue={initial.rate}
                    autoFocus
                />
            </Field>

            {/* Where to collect */}
            <Section
                icon={MapPin}
                title={t("Farm to collect from")}
                hint={
                    fromLast && !farmTyped
                        ? t(
                              "Filled in from this vendor's last rate. Change it if the farm is different.",
                          )
                        : t(
                              "The vendor or broker tells you where to pick up the birds. The driver sees this.",
                          )
                }
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                        label={t("Farm name")}
                        htmlFor="rate-farm-name"
                        error={errors.farm_name}
                        optional
                    >
                        <Input
                            id="rate-farm-name"
                            name="farm_name"
                            maxLength={120}
                            value={farm.name}
                            onChange={(e) => typeFarm("name", e.target.value)}
                            placeholder={t("e.g. Al-Noor Poultry Farm")}
                            className={fieldInput}
                        />
                    </Field>
                    <Field
                        label={t("Farm contact number")}
                        htmlFor="rate-farm-phone"
                        error={errors.farm_phone}
                        optional
                    >
                        <Input
                            id="rate-farm-phone"
                            name="farm_phone"
                            type="tel"
                            inputMode="tel"
                            dir="ltr"
                            maxLength={30}
                            value={farm.phone}
                            onChange={(e) => typeFarm("phone", e.target.value)}
                            placeholder="0300 1234567"
                            className={cn(fieldInput, "tabular-nums")}
                        />
                    </Field>
                </div>
                <Field
                    label={t("Farm address")}
                    htmlFor="rate-farm-address"
                    error={errors.farm_address}
                    optional
                >
                    <Input
                        id="rate-farm-address"
                        name="farm_address"
                        maxLength={255}
                        value={farm.address}
                        onChange={(e) => typeFarm("address", e.target.value)}
                        placeholder={t(
                            "e.g. Kot Abdul Malik, Sheikhupura Road",
                        )}
                        className={fieldInput}
                    />
                </Field>
            </Section>

            {/* When: the day given and the day we buy at it */}
            <Section
                icon={CalendarCheck}
                title={t("Dates")}
                hint={t(
                    "Settlement date is the day we buy at this rate (normally the next day). The purchase plan and all reports use it.",
                )}
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                        label={t("Rate date")}
                        htmlFor="rate-date"
                        error={errors.rate_date}
                    >
                        <Input
                            id="rate-date"
                            name="rate_date"
                            type="date"
                            required
                            value={rateDate}
                            onChange={(e) => changeRateDate(e.target.value)}
                            className={fieldInput}
                        />
                    </Field>
                    <Field
                        label={t("Settlement date")}
                        htmlFor="rate-settlement-date"
                        error={errors.settlement_date}
                    >
                        <Input
                            id="rate-settlement-date"
                            name="settlement_date"
                            type="date"
                            required
                            min={rateDate || undefined}
                            value={settlementDate}
                            onChange={(e) => {
                                setSettlementDate(e.target.value);
                                setSettlementTyped(true);
                            }}
                            className={fieldInput}
                        />
                    </Field>
                </div>
                {settlementDate && (
                    <p className="text-xs font-medium text-muted-foreground">
                        {t(
                            "Counted in the purchase plan and reports of :date.",
                            {
                                date: formatDayMedium(settlementDate),
                            },
                        )}
                    </p>
                )}
            </Section>

            {/* The rest */}
            <Section icon={ClipboardList} title={t("More details")}>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                        label={t("Birds available")}
                        htmlFor="rate-quantity"
                        error={errors.quantity}
                        optional
                    >
                        <Input
                            id="rate-quantity"
                            name="quantity"
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            defaultValue={initial.quantity ?? ""}
                            placeholder="e.g. 1500"
                            className={fieldInput}
                        />
                    </Field>
                </div>
                <Field
                    label={t("Note")}
                    htmlFor="rate-note"
                    error={errors.note}
                    optional
                >
                    <Input
                        id="rate-note"
                        name="note"
                        maxLength={500}
                        defaultValue={initial.note ?? ""}
                        placeholder={t("e.g. Birds ready by 4pm")}
                        className={fieldInput}
                    />
                </Field>
            </Section>
        </>
    );
}
