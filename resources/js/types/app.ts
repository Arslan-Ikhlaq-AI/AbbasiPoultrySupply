import type { PoultryType, Unit } from '@/lib/poultry';

/*
| Shapes of the data the Laravel controllers send to the pages.
| They mirror the API resources in app/Http/Resources.
*/

export type DateNavProps = {
    date: string; // YYYY-MM-DD
    today: string;
    prevDate: string;
    nextDate: string;
};

export type VendorMini = {
    id: number;
    name: string;
    kind: 'vendor' | 'broker';
    contact_person: string | null;
    phone: string;
    phone_display: string;
    location: string | null;
};

/** The farm a vendor or broker sends us to for the birds. */
export type Farm = {
    name: string | null;
    address: string | null;
    /** Digits with the country code, or the text as given. */
    phone: string | null;
    phone_display: string | null;
};

export type VendorOption = {
    id: number;
    name: string;
    kind?: string;
    /** The farm named with this vendor's most recent rate, to fill in again. */
    farm?: Farm | null;
};

export type Rate = {
    id: number;
    /** The day the vendor gave the rate. */
    date: string;
    /** The day we buy at it (normally the next day): the purchase plan and reports use this. */
    settlement_date: string;
    poultry_type: PoultryType;
    unit: Unit;
    /** Rs per kg, or per piece for layer. */
    rate: number;
    rate_per_maund: number | null;
    quantity: number | null;
    note: string | null;
    /** Where to collect the birds, when the vendor said. */
    farm: Farm | null;
    source: 'manual' | 'whatsapp' | 'form';
    is_selected: boolean;
    updated_at: string | null;
    vendor: VendorMini;
    previous_rate?: number | null;
};

export type Driver = {
    id: number;
    name: string;
    phone: string;
    phone_display: string;
    license_number: string | null;
    notes: string | null;
    is_active: boolean;
    login_email?: string | null;
    has_login: boolean;
};

export type Vehicle = {
    id: number;
    name: string;
    plate_number: string;
    capacity_kg: number | null;
    notes: string | null;
    is_active: boolean;
};

export type TripStatus = 'planned' | 'dispatched' | 'completed';

/** A driver + a vehicle for one day. */
export type Trip = {
    id: number;
    /** The delivery date. */
    date: string;
    /** The day the trip was made: its vendors can be collected from then on. */
    created_date: string;
    status: TripStatus;
    note: string | null;
    dispatched_at: string | null;
    completed_at: string | null;
    /** When it was ended and left the driver's app; null while it is running. */
    ended_at: string | null;
    /** "Bilal Ahmed · LEA-1234" */
    label: string;
    /**
     * A vehicle can go out with several drivers in turn on one day.
     * shift = this driver's turn (1 = first), shift_count = how many drivers it has.
     */
    shift: number;
    shift_count: number;
    driver: { id: number; name: string; phone: string; phone_display: string };
    vehicle: {
        id: number;
        name: string;
        plate_number: string;
        capacity_kg: number | null;
    };
    orders_count?: number;
    pickups_count?: number;
    /**
     * Office pages only: the trip (one vehicle with all its drivers for the
     * delivery day) this driver is on, numbered 1, 2, 3...
     */
    trip_number?: number;
};

/** The active drivers and vehicles to choose from when work is given out. */
export type FleetDriver = {
    id: number;
    name: string;
    last_vehicle_id?: number | null;
};
export type FleetVehicle = { id: number; name: string; plate_number: string };

export type PickupStatus = 'pending' | 'collected' | 'cancelled';

/** One line of a purchase plan: collect this from this vendor. */
export type Pickup = {
    id: number;
    poultry_type: PoultryType;
    unit: Unit;
    quantity: number;
    rate: number | null;
    estimated_amount: number;
    status: PickupStatus;
    collected_quantity: number | null;
    /** The vendor is paid only for what is delivered (weak or ill birds). */
    on_guarantee: boolean;
    /**
     * On guarantee, once collected. Until it is finished the quantities are a
     * suggestion, worked out from the trip.
     */
    guarantee: {
        finished: boolean;
        delivered: number;
        /** Not sold, kept in our warehouse: paid for. */
        warehouse: number;
        died: number;
        given_back: number;
        /** Until it is finished: neither delivered nor dead, somebody says where it goes. */
        left: number;
        /** What the office agreed to pay; null = quantity x rate. */
        agreed_amount: number | null;
        /** Deliveries of the trip still to do. */
        open_orders: number;
    } | null;
    /** What the vendor is paid for: 0 until collected, and until a guarantee is finished. */
    payable_quantity: number;
    /** Rs for it: quantity x rate, or the amount agreed for a guarantee. */
    payable_amount: number;
    collected_at: string | null;
    /** Name of who entered the collected amount (driver in the app, or office). */
    collected_by: string | null;
    /**
     * When it went to the driver's app: as soon as it has a driver and a rate.
     * Null while it is not on their phone.
     */
    sent_at: string | null;
    /** The day of the purchase plan it is on, where the page loads it. */
    plan_date?: string | null;
    note: string | null;
    /** Where to collect, copied from the vendor's rate for the day. */
    farm: Farm | null;
    vendor: VendorMini;
    trip: Trip | null;
};

export type PurchasePlan = {
    id: number;
    date: string;
    status: 'draft' | 'confirmed';
    note: string | null;
    confirmed_at: string | null;
    sent_at: string | null;
    items: Pickup[];
};

/** A customer's usual discount on one type: as typed, and per kg / piece. */
export type CustomerDiscount = {
    amount: number;
    unit: 'kg' | 'maund' | 'piece';
    /** Rs off per kg (broiler, breeder) or per piece (layer). */
    per_base: number;
};

export type CustomerDiscounts = Record<
    'broiler' | 'breeder' | 'layer',
    CustomerDiscount
>;

export type Customer = {
    id: number;
    name: string;
    phone: string;
    phone_display: string;
    contact_person: string | null;
    address: string | null;
    area: string | null;
    /** Place on the usual delivery route (1 = visited first); null = not on it yet. */
    route_position: number | null;
    notes: string | null;
    opening_balance: number;
    credit_limit: number | null;
    /** The driver who normally delivers here; new orders go on their trip by themselves. */
    usual_driver_id?: number | null;
    discounts: CustomerDiscounts;
    /** The kg of broiler they get for a maund; new orders start with it. */
    broiler_kg_per_maund: number;
    is_active: boolean;
    /** Created automatically from WhatsApp or the website; details still to be checked. */
    needs_review: boolean;
    /** Bought from a driver on the way; false = a regular customer. */
    is_random: boolean;
    source: 'manual' | 'whatsapp' | 'website' | 'driver';
    /** The customer's own order form (only for office staff who handle orders). */
    form_url?: string | null;
    /** What the customer owes us (negative = paid in advance). */
    balance: number;
    over_limit: boolean;
    orders_count?: number;
    created_at: string | null;
};

/** A customer as a stop on the usual delivery route. */
export type RouteStop = {
    id: number;
    name: string;
    area: string | null;
    address: string | null;
    route_position: number | null;
};

export type CustomerOption = {
    id: number;
    name: string;
    phone_display: string;
    area: string | null;
    discounts: CustomerDiscounts;
    /** The kg of broiler they get for a maund. */
    kg_per_maund: number;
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

export type PaymentStatus = 'unpaid' | 'partial' | 'paid';

export type OrderItem = {
    id: number;
    poultry_type: PoultryType;
    unit: Unit;
    /**
     * Ordered, in kg / pieces. Broiler counts 40 kg per maund here as everywhere;
     * the customer gets `kg_per_maund` (deliveryWeight in @/lib/poultry).
     */
    quantity: number;
    /** Broiler: the kg this customer gets for a maund on this order. */
    kg_per_maund: number;
    rate: number | null;
    /** Taken off the rate, per kg / per piece. */
    discount: number;
    /** rate - discount: what the customer pays per kg / piece. */
    net_rate: number | null;
    /** The same, but the line's share of a bill typed by hand. */
    billed_rate: number | null;
    delivered_quantity: number | null;
    /** Found dead by the customer after the delivery, as stored (kg / pieces). */
    dead_quantity: number;
    /** The same as the customer weighed it (kg on their scale, or pieces). */
    dead_weight: number;
    /** Taken off for them, typed by hand; null = by the rate. */
    manual_dead_amount: number | null;
    amount: number;
};

/** The selling rate in force on a day for one type. */
export type DayRate = {
    rate: number | null;
    /** The day the rate was set (may be earlier than the day asked about). */
    rate_date: string | null;
    /** false = the day's own rate is not set yet; an earlier day's rate is used. */
    is_set: boolean;
};

export type Order = {
    id: number;
    /** "#1024" */
    number: string;
    delivery_date: string;
    status: OrderStatus;
    status_label: string;
    /** link: the customer used their own order form link. */
    source: 'manual' | 'whatsapp' | 'website' | 'link' | 'driver';
    note: string | null;
    failure_reason: string | null;
    /** Place on the trip's route: 1 = delivered first. */
    stop_number: number | null;
    /** The trip that delivers it; null while it has no driver. */
    trip_id?: number | null;
    /** Driver's screen only: an earlier stop has to be done first. */
    locked?: boolean;
    /** When it was pushed to the driver's mobile app. */
    sent_at: string | null;
    delivered_at: string | null;
    /** Ordered quantity x (rate - discount). */
    estimated_amount: number;
    /** Taken off by discounts. */
    discount_amount: number;
    /** Made before the day's selling rate was set: may not go to a driver yet. */
    rate_pending: boolean;
    /** Delivered quantity x rate: what the customer owes for it. */
    total_amount: number;
    /** The bill typed by hand (dead birds still come off it); null = by the rate. */
    manual_amount: number | null;
    /** What the bill is by the rates, whatever was typed by hand. */
    rate_amount: number;
    /** Taken off the bill for birds found dead after delivery (total_amount is after it). */
    dead_amount: number;
    dead_note: string | null;
    dead_reported_at: string | null;
    paid_amount: number;
    outstanding: number;
    payment_status: PaymentStatus | null;
    customer?: {
        id: number;
        name: string;
        phone: string;
        phone_display: string;
        address: string | null;
        area: string | null;
        /** Place on the usual delivery route. */
        route_position: number | null;
        needs_review: boolean;
    };
    items: OrderItem[];
    trip: Trip | null;
    /** One of several parts of an order, or something is missing on it; null = neither. */
    split?: OrderSplit | null;
    created_at: string | null;
};

/** What one driver gave for another one who was short at the same customer. */
export type OrderCover = {
    order_id: number | null;
    number: string | null;
    /** The other driver. */
    driver: string | null;
    plate_number: string | null;
    poultry_type: PoultryType;
    quantity: number;
    /** Really handed over; null until it is delivered. */
    given: number | null;
};

/** How an order is divided over several drivers (quantities in kg / pieces). */
export type OrderSplit = {
    part: number;
    parts: number;
    others: {
        order_id: number;
        number: string;
        status: OrderStatus;
        driver: string | null;
        plate_number: string | null;
        items: { poultry_type: PoultryType; quantity: number }[];
    }[];
    /** In this order's quantity, because that driver was short. */
    gives: OrderCover[];
    /** Short here, and that driver gives it. */
    covered: OrderCover[];
    /** Short here, and nobody brings it. */
    rest: { item_id: number; poultry_type: PoultryType; quantity: number }[];
};

export type TransferSide = {
    trip_id: number;
    driver: string;
    phone: string;
    plate_number: string;
};

/** Birds one driver takes from another vehicle on the road. */
export type TripTransfer = {
    id: number;
    status: 'pending' | 'done' | 'cancelled';
    poultry_type: PoultryType;
    /** Planned, in kg / pieces. */
    quantity: number;
    /** Really taken. */
    moved_quantity: number | null;
    note: string | null;
    done_at: string | null;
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

export type PaymentMethod =
    | 'cash'
    | 'easypaisa'
    | 'jazzcash'
    | 'bank'
    /** Payments saved before Easypaisa and JazzCash were two choices. */
    | 'online'
    | 'cheque';

/** Where a payment stands: received, waiting to clear, or bounced. */
export type ClearanceStatus = 'cleared' | 'pending' | 'bounced';

/** One page of a long list, as the server sends it. */
export type Paginated<T> = {
    data: T[];
    meta: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
        from: number | null;
        to: number | null;
    };
    links: { prev: string | null; next: string | null };
};

export type Payment = {
    id: number;
    receipt: string;
    amount: number;
    paid_on: string;
    method: PaymentMethod;
    method_label: string;
    /** delivery = taken by the driver; collection = collected later by the cashier */
    source: 'delivery' | 'collection';
    /** Received, waiting to clear (cheque / transfer) or bounced (no longer counted). */
    status: ClearanceStatus;
    status_label: string;
    /** Cheque number or transaction id. */
    reference: string | null;
    cleared_on: string | null;
    bounced_on: string | null;
    /** Why it bounced. */
    status_note: string | null;
    /** What the money paid off. */
    kind: 'delivery' | 'opening_balance' | 'advance';
    balance_before: number;
    balance_after: number;
    note: string | null;
    customer?: { id: number; name: string; phone_display: string };
    order: { id: number; number: string; delivery_date: string } | null;
    collected_by?: { id: number; name: string } | null;
    created_at: string | null;
};

export type Purchase = {
    id: number;
    date: string;
    kind: 'daily' | 'stocking';
    poultry_type: PoultryType;
    unit: Unit;
    /** What the vendor is paid for. */
    quantity: number;
    /** What reached the warehouse. */
    received: number;
    /** Died or missing on the way (quantity - received). */
    short: number;
    rate: number;
    amount: number;
    note: string | null;
    vendor?: { id: number; name: string; kind: string };
    created_by?: { id: number; name: string } | null;
    created_at: string | null;
};

export type StockMovementType =
    | 'collected'
    | 'stocked'
    | 'delivered'
    | 'loaded'
    | 'returned'
    | 'loss'
    | 'adjustment'
    | 'handover'
    | 'vendor_return';

export type StockMovement = {
    id: number;
    date: string;
    poultry_type: PoultryType;
    unit: Unit;
    type: StockMovementType;
    type_label: string;
    quantity: number;
    warehouse_change: number;
    vehicle_change: number;
    reason: string | null;
    trip: { id: number; label: string } | null;
    created_by?: { id: number; name: string } | null;
    created_at: string | null;
};

export type StaffUser = {
    id: number;
    name: string;
    email: string;
    phone: string | null;
    role: 'admin' | 'manager' | 'accountant' | 'driver';
    role_label: string;
    is_active: boolean;
    driver_id?: number | null;
};

export type Option = { value: string; label: string };

/** How much of an expense is paid: fully, half (some of it) or not at all. */
export type ExpenseStatus = 'paid' | 'partial' | 'unpaid';

/** Money the business spent, or still has to pay, on one day. */
export type Expense = {
    id: number;
    date: string; // YYYY-MM-DD
    name: string;
    reason: string | null;
    amount: number;
    paid_amount: number;
    remaining: number;
    /** What it was paid from. */
    method: PaymentMethod;
    method_label: string;
    status: ExpenseStatus;
    /** Set when the money went to a driver (salary, wage, advance). */
    driver_id: number | null;
    driver: { id: number; name: string } | null;
    created_by: { id: number; name: string } | null;
};

export type ExpenseTotals = {
    total: number;
    paid: number;
    remaining: number;
    count: number;
};

/** All the expenses of one day, with that day's totals. */
export type ExpenseDay = ExpenseTotals & {
    date: string;
    expenses: Expense[];
};
