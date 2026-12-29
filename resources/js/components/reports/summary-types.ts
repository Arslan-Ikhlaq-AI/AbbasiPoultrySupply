import type { Accounts } from '@/components/money/types';
import type { PoultryType } from '@/lib/poultry';
import type { OrderStatus } from '@/types/app';
import type { RangeBalance } from './cash-summary';

type MethodRow = {
    method: string;
    label: string;
    payments: number;
    amount: number;
};

export type ExpenseRow = {
    id: number;
    date: string;
    name: string;
    reason: string | null;
    driver: string | null;
    amount: number;
    paid: number;
    remaining: number;
    status: 'paid' | 'partial' | 'unpaid';
    status_label: string;
};

type ExpenseTotals = {
    count: number;
    amount: number;
    paid: number;
    remaining: number;
};

/** OverallReportService::report() */
export type OverallReport = {
    from: string;
    to: string;
    days: number;
    orders: {
        statuses: { status: OrderStatus; label: string; orders: number }[];
        totals: {
            orders: number;
            delivered: number;
            open: number;
            failed: number;
            cancelled: number;
            customers: number;
            amount: number;
            paid: number;
            owed: number;
        };
    };
    types: {
        poultry_type: PoultryType;
        bought_quantity: number;
        bought_amount: number;
        buy_rate: number;
        sold_quantity: number;
        sold_amount: number;
        sell_rate: number | null;
        lost_quantity: number;
        profit: number;
    }[];
    purchases: {
        kinds: {
            kind: 'daily' | 'stocking';
            label: string;
            purchases: number;
            amount: number;
        }[];
        totals: { purchases: number; amount: number; vendors: number };
    };
    vendor_payments: {
        methods: MethodRow[];
        totals: { payments: number; amount: number };
    };
    vendors: {
        rows: {
            vendor_id: number;
            name: string;
            purchases: number;
            bought: number;
            paid: number;
            owed_now: number;
        }[];
        totals: {
            purchases: number;
            bought: number;
            paid: number;
            owed_now: number;
        };
    };
    collections: {
        methods: MethodRow[];
        totals: {
            receipts: number;
            amount: number;
            at_delivery: number;
            later: number;
            customers: number;
        };
    };
    customers: {
        rows: {
            customer_id: number;
            name: string;
            area: string | null;
            orders: number;
            billed: number;
            received: number;
            owed_now: number;
        }[];
        totals: {
            orders: number;
            billed: number;
            received: number;
            owed_now: number;
        };
        new: number;
    };
    expenses: {
        rows: ExpenseRow[];
        groups: ({ name: string } & ExpenseTotals)[];
        totals: ExpenseTotals;
    };
    driver_payments: { rows: ExpenseRow[]; totals: ExpenseTotals };
    drivers: {
        rows: {
            driver_id: number;
            name: string;
            trips: number;
            deliveries: number;
            delivered_amount: number;
            collected: number;
            pay: number;
            paid: number;
            pay_remaining: number;
        }[];
        totals: {
            trips: number;
            deliveries: number;
            delivered_amount: number;
            collected: number;
            pay: number;
            paid: number;
            pay_remaining: number;
        };
    };
    cash: {
        in: number;
        in_methods: MethodRow[];
        out_vendors: number;
        out_vendor_methods: MethodRow[];
        out_expenses: number;
        out_drivers: number;
        out: number;
        net: number;
    };
    result: {
        sales: number;
        /** Sent, but not shown on the page. */
        cost_of_sales: number;
        gross_profit: number;
        expenses: number;
        driver_payments: number;
        net_profit: number;
    };
    balance: RangeBalance;
    /** Where the money is: cash, Easypaisa, JazzCash, bank. */
    accounts: Accounts;
    now: {
        outstanding: number;
        customers_owing: number;
        vendor_payable: number;
        stock_value: number;
    };
    periods: {
        by: 'day' | 'month';
        rows: {
            period: string;
            orders: number;
            sales: number;
            purchases: number;
            expenses: number;
            received: number;
            paid_vendors: number;
        }[];
    };
};
