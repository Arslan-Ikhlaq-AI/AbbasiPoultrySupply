import type { PoultryType } from '@/lib/poultry';
import type { StockMovement } from '@/types/app';

/**
 * How the warehouse changed, in kg / pieces of one type. All positive except
 * `corrected`, which is + when the count found more and - when it found less.
 */
export type StockFlow = {
    /** Bulk purchases, and pickups collected with no driver. */
    bought: number;
    /** Unsold stock drivers brought back. */
    returned: number;
    /** Loaded onto vehicles, or delivered straight from the warehouse. */
    sent_out: number;
    /** Dead birds, weight loss, missing, short on arrival (warehouse only). */
    lost: number;
    corrected: number;
    /** With the drivers (not in the warehouse). */
    drivers_collected: number;
    delivered: number;
    lost_on_vehicles: number;
    /** How many stock entries make up these figures. */
    entries: number;
};

export type StockDay = StockFlow & {
    date: string;
    opening: number;
    closing: number;
};

export type DailyStockReport = {
    poultry_type: PoultryType;
    /** Warehouse stock at the start of the first day. */
    opening: number;
    /** Warehouse stock at the end of the last day. */
    closing: number;
    totals: StockFlow;
    /** Newest day first. */
    days: StockDay[];
};

export type StockTypeSummary = StockFlow & {
    poultry_type: PoultryType;
    opening: number;
    closing: number;
    /** Warehouse and vehicles together. */
    lost_total: number;
    /** Lost as a share of what came in, in %. Null when nothing came in. */
    loss_rate: number | null;
    /** Rs, at the average buying rate of these days. */
    loss_value: number;
    cost_rate: number | null;
    bulk: {
        purchases: number;
        bought: number;
        received: number;
        amount: number;
    };
    now: {
        warehouse: number;
        vehicle: number;
        unit_cost: number | null;
        value: number;
    };
};

export type LossReasonRow = {
    reason: string;
    entries: number;
    types: Record<PoultryType, number>;
};

export type BulkVendorRow = {
    name: string;
    purchases: number;
    amount: number;
    types: { poultry_type: PoultryType; bought: number; short: number }[];
};

export type OverallStockReport = {
    from: string;
    to: string;
    days: number;
    types: StockTypeSummary[];
    value_now: number;
    loss_value: number;
    reasons: LossReasonRow[];
    losses: StockMovement[];
    losses_count: number;
    corrections: StockMovement[];
    corrections_count: number;
    vendors: BulkVendorRow[];
};
