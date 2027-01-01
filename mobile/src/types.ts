/*
| What the Laravel API sends (see ../docs/API.md and app/Http/Resources).
| As the API sends them, quantities are always kg (broiler, breeder) or pieces (layer); rates are per kg or per piece.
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
    /** The delivery date: "2026-12-02" */
    date: string;
    /** The day it was made; its vendors can be collected from then on. */
    created_date?: string;
    driver: { name: string };
    vehicle: { name: string; plate_number: string };
};

export type Pickup = {
    id: number;
    poultry_type: PoultryType;
    quantity: number;
    status: 'pending' | 'collected' | 'cancelled';
    collected_quantity: number | null;
    /** The vendor is paid only for what is delivered. These three are missing from an older server. */
    on_guarantee?: boolean;
    /** Once collected. Until it is finished the quantities are a suggestion. */
    guarantee?: {
        finished: boolean;
        /** These three are missing from an older server. */
        delivered?: number;
        /** Not sold, kept in our warehouse. */
        warehouse?: number;
        /** Not finished: somebody has to say where this goes. */
        left?: number;
        died: number;
        given_back: number;
        /** Deliveries of the trip still to do. */
        open_orders: number;
    } | null;
    /** Once the guarantee is finished: what the vendor is paid for. */
    payable_quantity?: number;
    note: string | null;
    /** Where to collect, when the vendor sent us to a farm. */
    farm?: { name: string | null; address: string | null } | null;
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
    /** The kg this customer gets for a maund of broiler. Missing from an older server. */
    kg_per_maund?: number;
    rate: number | null;
    /** Off the rate, per kg / piece, and what is left of it. */
    discount?: number;
    net_rate?: number | null;
    delivered_quantity: number | null;
};

export type Order = {
    id: number;
    number: string;
    status: OrderStatus;
    status_label: string;
    /** Place on the trip's route: 1 = delivered first. */
    stop_number: number | null;
    /** An earlier stop has to be finished first; the server refuses it until then. */
    locked?: boolean;
    note: string | null;
    failure_reason: string | null;
    estimated_amount: number;
    /** The bill typed by hand; null = by the rate. */
    manual_amount?: number | null;
    total_amount: number;
    paid_amount: number;
    customer: {
        name: string;
        phone: string;
        address: string | null;
        area: string | null;
    };
    items: OrderItem[];
    /** One of several parts of an order, or something is missing on it. Missing from an older server. */
    split?: OrderSplit | null;
};

/** What one driver gave for another one who was short at the same customer. */
export type OrderCover = {
    /** The other driver. */
    driver: string | null;
    poultry_type: PoultryType;
    quantity: number;
    /** Really handed over; null until it is delivered. */
    given: number | null;
};

/** How an order is divided over several drivers. */
export type OrderSplit = {
    part: number;
    parts: number;
    others: {
        order_id: number;
        number: string;
        status: OrderStatus;
        driver: string | null;
        items: { poultry_type: PoultryType; quantity: number }[];
    }[];
    /** In this order's quantity, because that driver was short. */
    gives: OrderCover[];
    /** Short here, and that driver gives it. */
    covered: OrderCover[];
    /** Short here, and nobody brings it. */
    rest: { item_id: number; poultry_type: PoultryType; quantity: number }[];
};

type TransferSide = {
    trip_id: number;
    driver: string;
    phone: string;
    plate_number: string;
};

/** Birds one driver takes from another vehicle on the road. */
export type Transfer = {
    id: number;
    status: 'pending' | 'done' | 'cancelled';
    poultry_type: PoultryType;
    quantity: number;
    /** Really taken. */
    moved_quantity: number | null;
    note: string | null;
    from: TransferSide;
    to: TransferSide;
    /** The delivery it is for. */
    order: {
        id: number;
        number: string;
        customer: string;
        kg_per_maund: number | null;
    } | null;
};

/** A regular customer the driver can sell to on the way. */
export type SaleCustomer = {
    id: number;
    name: string;
    phone: string;
    phone_display: string;
    area: string | null;
    kg_per_maund: number;
    /** Rs off per kg / piece. */
    discounts: Record<PoultryType, number>;
    /** Their order on this trip that is still to deliver. */
    open_order_id: number | null;
    /** `elsewhere`: with another driver, or still at the office. */
    order_today: 'mine' | 'elsewhere' | 'delivered' | null;
};

export type SaleOptions = {
    customers: SaleCustomer[];
    /** The day's rates per kg / piece. */
    rates: Record<PoultryType, number | null>;
};

/** One type on the vehicle, in kg / pieces: what came on, what went off, what is left. */
export type TypeStock = {
    poultry_type: PoultryType;
    collected: number;
    /** kg that what was collected or loaded loses on the way by the standard. Missing from an older server. */
    standard_loss?: number;
    loaded: number;
    taken_over: number;
    delivered: number;
    returned: number;
    /** Taken on guarantee, given back to the vendor. Missing from an older server. */
    vendor_return?: number;
    lost: number;
    /** `lost` as kg on the customer's scale. Missing from an older server. */
    lost_weight?: number;
    delivered_weight?: number;
    to_deliver_weight?: number;
    handed_over: number;
    /** Negative = more was delivered than was collected or loaded. */
    on_vehicle: number;
    to_collect: number;
    to_deliver: number;
};

/** Something that changed what is on the vehicle, with what was left after it. */
export type StockStep = {
    id: string;
    kind:
        | 'collected'
        | 'loaded'
        | 'taken_over'
        | 'delivered'
        | 'returned'
        | 'loss'
        | 'vendor_return'
        | 'handed_over';
    /** The customer, the vendor, or a note. */
    name: string | null;
    at: string | null;
    /** Plus = came onto the vehicle, minus = went off it. */
    /** `weight`: the same on the customer's scale. Missing from an older server. */
    changes: {
        poultry_type: PoultryType;
        quantity: number;
        weight?: number;
    }[];
    left: { poultry_type: PoultryType; quantity: number }[];
};

export type VehicleStock = { types: TypeStock[]; steps: StockStep[] };

/** One trip with what the office sent the driver for it. */
export type TripWork = {
    trip: Trip;
    pickups: Pickup[];
    /** Only on the delivery date. */
    deliveries: Order[];
    /** Before the delivery date: when the orders show, and how many there are. */
    deliveries_later?: { date: string; count: number } | null;
    /** Missing from a server that is older than the app. */
    vehicle_stock?: VehicleStock | null;
    /** Who has the vehicle after this driver today: what is left stays on it for them. */
    next_driver?: string | null;
    /** On guarantee on this vehicle today, also from the drivers before. Missing from an older server. */
    guarantees?: Pickup[];
    /** To take from another vehicle, or to give to one. Missing from an older server. */
    transfers?: Transfer[];
    summary: {
        pickups_total: number;
        pickups_done: number;
        deliveries_total: number;
        deliveries_done: number;
        /** Another driver still has to take birds from this vehicle. Missing from an older server. */
        transfers_to_give?: number;
        /** Everything received for these orders, whatever the method. */
        cash_collected: number;
    };
};

/** The first trip's work is also beside the list, where older servers have it. */
export type Tasks = Omit<TripWork, 'trip' | 'summary'> & {
    date: string;
    trip: Trip | null;
    summary: TripWork['summary'] | null;
    /**
     * Every trip that is not ended, the earliest first: the ones delivering
     * today, and the ones made today with vendors to collect. Missing from a server older than the app, which
     * cannot end trips either.
     */
    trips?: TripWork[];
    /** There is no trip because the driver ended it. */
    trip_ended?: boolean;
};

export type PaymentMethod =
    | 'cash'
    | 'easypaisa'
    | 'jazzcash'
    | 'bank'
    /** Payments saved before Easypaisa and JazzCash were two choices. */
    | 'online'
    | 'cheque';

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
