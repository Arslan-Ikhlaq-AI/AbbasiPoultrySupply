export type TodayVsYesterday = {
    today: number;
    yesterday: number;
};

export type DashboardStats = {
    revenue: TodayVsYesterday;
    orders: TodayVsYesterday;
    birds: TodayVsYesterday;
    vehicles: { on_road: number; total: number };
};

export type RevenuePoint = {
    date: string; // YYYY-MM-DD
    amount: number;
};

export type OrderStatus = 'pending' | 'processing' | 'in_transit' | 'delivered';

export type Order = {
    id: string;
    customer: string;
    items: string;
    amount: number;
    status: OrderStatus;
    time: string;
};

export type StockItem = {
    name: string;
    quantity: number;
    capacity: number;
    unit: string;
};

export type DeliveryStatus = 'loading' | 'in_transit' | 'delivered';

export type Delivery = {
    vehicle: string;
    driver: string;
    destination: string;
    progress: number;
    eta: string;
    status: DeliveryStatus;
};
