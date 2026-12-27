import { formatDayShort, parseLocalDate } from '@/lib/format';
import { dateLocale } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import type { OrderStatus } from '@/types/app';

/** What is chosen (ReportController::filters). */
export type ReportFilters = {
    customer: number | null;
    from: string;
    to: string;
    type: PoultryType | null;
    show: 'all' | 'deliveries' | 'payments';
    method: string | null;
    bill: 'unpaid' | 'partial' | 'paid' | null;
    driver: number | null;
    /** The columns of the statement to show. */
    columns: string[];
};

/** CustomerStatementService::COLUMNS */
export type ReportColumn = {
    key: string;
    label: string;
    /** Cannot be hidden. */
    always: boolean;
};

/** CustomerStatementService::statement(). Lines come as text, ready to show. */
export type Statement = {
    opening: number;
    closing: number;
    amount: number;
    payment: number;
    rows: {
        date: string;
        amount: number | null;
        payment: number | null;
        balance: number;
        lines: Record<string, string[]>;
    }[];
};

export type ReportCustomerOption = {
    id: number;
    name: string;
    phone_display: string;
    area: string | null;
    is_active: boolean;
};

export type ReportItem = {
    poultry_type: PoultryType;
    ordered_quantity: number;
    /** null until the order is delivered. */
    delivered_quantity: number | null;
    rate: number | null;
    discount: number;
    net_rate: number | null;
    amount: number;
};

export type ReportOrder = {
    order_id: number;
    number: string;
    delivery_date: string;
    status: OrderStatus;
    status_label: string;
    delivered: boolean;
    items: ReportItem[];
    amount: number;
    paid: number;
    paid_at_delivery: number;
    owed: number;
    note: string | null;
    failure_reason: string | null;
};

export type ReportTypeTotal = {
    poultry_type: PoultryType;
    quantity: number;
    /** The same on the customer's scale (each order has its own kg per maund). */
    weight: number;
    amount: number;
    average_rate: number | null;
    orders: number;
};

export type ReportPayment = {
    payment_id: number;
    paid_on: string;
    receipt: string;
    /** null = opening balance or advance, not one order. */
    order_number: string | null;
    amount: number;
    method: string;
    source: 'delivery' | 'collection';
    collected_by: string | null;
    note: string | null;
};

/** ReportService::customerReport() */
export type CustomerReport = {
    customer: {
        id: number;
        name: string;
        phone_display: string;
        area: string | null;
        address: string | null;
        is_active: boolean;
    };
    rows: ReportOrder[];
    types: ReportTypeTotal[];
    payments: ReportPayment[];
    totals: {
        orders: number;
        delivered_orders: number;
        not_delivered_orders: number;
        amount: number;
        paid: number;
        paid_at_delivery: number;
        owed: number;
        /** The payments listed; account.received is all of them. */
        received: number;
    };
    account: {
        brought_forward: number;
        billed: number;
        received: number;
        closing: number;
        now: number;
    };
};

const dayMonthYear = new Intl.DateTimeFormat(dateLocale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
});

/** Dates from the server, trimmed to YYYY-MM-DD whatever the database adds. */
export const day = (value: string): string => value.slice(0, 10);

/** "29 Nov 2026" */
export function formatDate(value: string): string {
    return dayMonthYear.format(parseLocalDate(day(value)));
}

/** "29 Nov 2026" or "1 Dec – 7 Dec 2026". */
export function rangeLabel(from: string, to: string): string {
    if (from === to) {
        return formatDate(from);
    }

    const sameYear = from.slice(0, 4) === to.slice(0, 4);

    return `${sameYear ? formatDayShort(from) : formatDate(from)} – ${formatDate(to)}`;
}
