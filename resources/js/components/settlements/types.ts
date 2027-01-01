import type { PoultryType } from "@/lib/poultry";
import type { DateNavProps, OrderSplit, OrderStatus } from "@/types/app";

/*
| Shapes sent by App\Services\SettlementService.
*/

/** How a day stands: never settled (null), settled, or opened again. */
export type Settlement = {
    settled: boolean;
    settled_at: string | null;
    settled_by: string | null;
    unsettled_at: string | null;
    unsettled_by: string | null;
    /** Driver id => cash handed in (driver settlement). */
    handovers: Record<string, number>;
    /** Cash in hand when the day was closed (account settlement). */
    cash_counted: number | null;
    /** Cash in hand the next day starts with; null = previous amount + profit. */
    carry_amount: number | null;
    note: string | null;
};

export type SettlementPageProps<TReport> = DateNavProps & {
    report: TReport;
    settlement: Settlement | null;
    /** The day is settled, but something has been changed since. */
    changed: boolean;
};

/* -------------------------- Driver settlement -------------------------- */

export type DriverPickup = {
    id: number;
    vendor: string;
    poultry_type: PoultryType;
    planned_quantity: number;
    /** null while not collected yet. */
    quantity: number | null;
    rate: number | null;
    amount: number;
    collected: boolean;
    /** The vendor is paid only for what is delivered. */
    on_guarantee: boolean;
    /** On guarantee and not finished: the amount is not known yet (0). */
    guarantee_open: boolean;
};

export type DriverDelivery = {
    order_id: number;
    number: string;
    customer: string;
    area: string | null;
    status: OrderStatus;
    items: {
        poultry_type: PoultryType;
        quantity: number;
        rate: number | null;
        amount: number;
    }[];
    /** Part of a split order, and what one driver gave for another. */
    split?: OrderSplit | null;
    total: number;
    received: number;
    received_cash: number;
    outstanding: number;
};

export type DriverStock = {
    poultry_type: PoultryType;
    collected: number;
    loaded: number;
    delivered: number;
    returned: number;
    lost: number;
    handover: number;
    left: number;
};

export type DriverTotals = {
    pickups: number;
    pickups_done: number;
    vendor_amount: number;
    deliveries: number;
    deliveries_done: number;
    sales: number;
    received: number;
    received_cash: number;
    received_other: number;
    outstanding: number;
};

export type DriverDay = {
    trip_id: number;
    driver: { id: number; name: string; phone: string };
    vehicle: { name: string; plate_number: string };
    shift: number;
    status: "planned" | "dispatched" | "completed";
    pickups: DriverPickup[];
    deliveries: DriverDelivery[];
    stock: DriverStock[];
    totals: DriverTotals;
};

/** One trip: one vehicle on one day, with every driver who took it out. */
export type TripDay = {
    key: string;
    date: string;
    /** 1, 2, 3... for the trips of that day, in the order they were made. */
    number: number;
    vehicle: { id?: number; name: string; plate_number: string };
    status: "planned" | "dispatched" | "completed";
    drivers: {
        trip_id: number;
        id: number;
        name: string;
        phone: string;
        shift: number;
        status: "planned" | "dispatched" | "completed";
        deliveries: number;
        deliveries_done: number;
        received: number;
        received_cash: number;
    }[];
    pickups: (DriverPickup & { driver: string })[];
    deliveries: (DriverDelivery & { driver: string })[];
    /** For the whole trip: hand-overs between its drivers cancel out. */
    stock: {
        poultry_type: PoultryType;
        collected: number;
        loaded: number;
        /** Taken from (+) or given to (-) another vehicle on the road. */
        moved: number;
        /** Everything put on the vehicle. */
        total: number;
        delivered: number;
        returned: number;
        lost: number;
        left: number;
    }[];
    totals: DriverTotals;
};

export type DriverReport = {
    date: string;
    drivers: DriverDay[];
    trips: TripDay[];
    totals: DriverTotals;
};

export type TripsPageProps = {
    filters: { from: string; to: string };
    today: string;
    trips: TripDay[];
    totals: DriverTotals;
};

/* -------------------------- Account settlement ------------------------- */

export type VendorLine = {
    vendor_id: number;
    name: string;
    quantities: { poultry_type: PoultryType; quantity: number }[];
    opening: number;
    bought: number;
    paid: number;
    closing: number;
};

export type CustomerLine = {
    customer_id: number;
    name: string;
    area: string | null;
    opening: number;
    billed: number;
    received_at_delivery: number;
    received_later: number;
    received: number;
    closing: number;
};

export type DriverCashLine = {
    driver_id: number | null;
    name: string | null;
    received: number;
    cash: number;
    other: number;
    /** null until the driver settlement for the day is settled. */
    handed_over: number | null;
    difference: number | null;
};

export type ExpenseLine = {
    id: number;
    name: string;
    reason: string | null;
    driver: string | null;
    amount: number;
    paid: number;
    remaining: number;
    status: "paid" | "partial" | "unpaid";
};

type ExpenseBlock = {
    rows: ExpenseLine[];
    totals: { amount: number; paid: number; remaining: number };
};

export type AccountReport = {
    date: string;
    vendors: {
        rows: VendorLine[];
        totals: Record<"opening" | "bought" | "paid" | "closing", number>;
        owed_all: number;
    };
    customers: {
        rows: CustomerLine[];
        totals: Record<
            | "opening"
            | "billed"
            | "received_at_delivery"
            | "received_later"
            | "received"
            | "closing",
            number
        >;
        owed_all: number;
    };
    drivers: {
        rows: DriverCashLine[];
        totals: Record<"received" | "cash" | "other", number>;
        settled: boolean;
    };
    expenses: ExpenseBlock;
    salaries: ExpenseBlock;
    cash: {
        in: { cash: number; other: number };
        out: {
            vendors_cash: number;
            vendors_other: number;
            expenses: number;
            salaries: number;
        };
        in_total: number;
        out_total: number;
        net_cash: number;
        /** Missing in days settled before accounts were kept. */
        expenses_other?: number;
        /** Cash put in the bank, and cash taken out of it. */
        moved_out?: number;
        moved_in?: number;
        net_all: number;
    };
    result: {
        sales: number;
        purchases: number;
        expenses: number;
        margin: number;
    };
};
