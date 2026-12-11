/*
| What the Laravel API sends (see ../docs/API.md and app/Http/Resources).
| Quantities are always kg (broiler, breeder) or pieces (layer); rates are per kg or per piece.
| Keep PoultryType in step with app/Enums/PoultryType.php.
*/

export type PoultryType = 'broiler' | 'breeder' | 'layer';
export type Unit = 'kg' | 'maund' | 'piece';

export type User = {
    id: number;
    name: string;
    role: Role;
};

export type Role = 'admin' | 'manager' | 'accountant' | 'driver';

/** Roles that may use this app: drivers deliver, the Munshi collects money. */
export type AppRole = 'driver' | 'accountant';


export type Trip = {
    id: number;
    driver: { name: string };
    vehicle: { name: string; plate_number: string };
};

export type Pickup = {
    id: number;
    poultry_type: PoultryType;
    quantity: number;
    status: 'pending' | 'collected' | 'cancelled';
    collected_quantity: number | null;
    note: string | null;
    vendor: { name: string; phone: string; location: string | null };
};

export type OrderStatus =
    | 'needs_confirmation'
    | 'pending'
    | 'collected'
    | 'in_transit'
    | 'delivered'
    | 'partially_delivered'
    | 'failed'
    | 'cancelled';

export type OrderItem = {
    id: number;
    poultry_type: PoultryType;
    quantity: number;
    rate: number | null;
    delivered_quantity: number | null;
};

export type Order = {
    id: number;
    number: string;
    status: OrderStatus;
    status_label: string;
    note: string | null;
    failure_reason: string | null;
    estimated_amount: number;
    total_amount: number;
    paid_amount: number;
    customer: {
        name: string;
        phone: string;
        address: string | null;
        area: string | null;
    };
    items: OrderItem[];
};

export type Tasks = {
    date: string;
    trip: Trip | null;
    pickups: Pickup[];
    deliveries: Order[];
    summary: {
        pickups_total: number;
        pickups_done: number;
        deliveries_total: number;
        deliveries_done: number;
        /** Everything received for these orders, whatever the method. */
        cash_collected: number;
    } | null;
};

export type PaymentMethod = 'cash' | 'bank' | 'online' | 'cheque';

/** One delivery that is not fully paid, or one of the day's deliveries. */
export type CollectionOrder = {
    id: number;
    number: string;
    delivery_date: string;
    days_ago: number;
    total: number;
    paid: number;
    /** Taken by the driver at the door. */
    paid_driver: number;
    /** Collected later by the office. */
    paid_office: number;
    /** Cheques and transfers not in the account yet. */
    waiting: number;
    outstanding: number;
    driver?: string | null;
    items?: { poultry_type: PoultryType; quantity: number; amount: number }[];
};

export type CollectionCustomer = {
    customer: {
        id: number;
        name: string;
        phone: string;
        phone_display: string;
        area: string | null;
        address: string | null;
        over_limit: boolean;
    };
    /** Everything owed now (negative = paid in advance). */
    balance: number;
    opening_outstanding: number;
    earlier: CollectionOrder[];
    earlier_outstanding: number;
    /** Only for customers delivered to on the day. */
    orders?: CollectionOrder[];
    day?: {
        total: number;
        paid_driver: number;
        paid_office: number;
        outstanding: number;
        status: 'paid_to_driver' | 'closed' | 'partial' | 'unpaid';
    };
    /** Only for the other customers who owe. */
    last_delivery?: string | null;
};

export type CollectionDay = {
    date: string;
    delivered: CollectionCustomer[];
    others: CollectionCustomer[];
    totals: {
        customers: number;
        customers_closed: number;
        sales: number;
        paid_driver: number;
        day_outstanding: number;
        all_outstanding: number;
        collected_today: number;
    };
};
