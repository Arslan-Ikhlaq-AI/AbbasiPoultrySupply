/*
| What the Laravel API sends (see ../docs/API.md and app/Http/Resources).
| Quantities are always kg (broiler, layer) or pieces; rates are per kg or per piece.
*/

export type PoultryType = 'broiler' | 'layer' | 'piece';
export type Unit = 'kg' | 'maund' | 'piece';

export type User = {
    id: number;
    name: string;
    role: 'admin' | 'manager' | 'cashier' | 'driver';
};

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
