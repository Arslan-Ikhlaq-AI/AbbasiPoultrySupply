import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type {
    CollectionDay,
    PaymentMethod,
    PoultryType,
    SaleOptions,
    Tasks,
    Unit,
    User,
} from './types';

const SERVER_PORT = 8001;
const TIMEOUT_MS = 20_000;

/** The live server. Release builds (the APK) talk to this one by default. */
export const LIVE_SERVER_URL = 'https://app.abbasipoultryservices.com';

/** The test server, chosen by tapping the logo on the login screen 5 times. */
export const DEV_SERVER_URL = 'https://dev.abbasipoultryservices.com';

/**
 * Where the Laravel server is.
 *
 * Set EXPO_PUBLIC_API_URL (https://your-domain) to choose a server. Otherwise
 * a release build uses the live server, and while developing it is the
 * computer running `npm start`, whose address Expo already knows, on port 8001.
 */
function defaultServerUrl(): string {
    const configured = process.env.EXPO_PUBLIC_API_URL;

    if (configured) {
        return configured.replace(/\/+$/, '');
    }

    if (!__DEV__) {
        return LIVE_SERVER_URL;
    }

    const host =
        Platform.OS === 'web'
            ? window.location.hostname
            : Constants.expoConfig?.hostUri?.split(':')[0];

    return `http://${host ?? 'localhost'}:${SERVER_PORT}`;
}

const DEFAULT_SERVER_URL = defaultServerUrl();

let serverUrl = DEFAULT_SERVER_URL;

/** The server the app is talking to now. */
export function getServerUrl(): string {
    return serverUrl;
}

/** True while the app talks to the dev (test) server. */
export function isDevServer(): boolean {
    return serverUrl === DEV_SERVER_URL;
}

/** Switch between the dev server and the normal one (live in the APK). */
export function setDevServer(dev: boolean): void {
    serverUrl = dev ? DEV_SERVER_URL : DEFAULT_SERVER_URL;
}

/** An error whose message can be shown to the driver as it is. */
export class ApiError extends Error {
    constructor(
        message: string,
        /** HTTP status; 0 = the server could not be reached. */
        readonly status: number,
    ) {
        super(message);
    }
}

let token: string | null = null;
let onSignedOut: () => void = () => {};

export function setToken(value: string | null): void {
    token = value;
}

/** Called when the server no longer accepts our token. */
export function setSignedOutHandler(handler: () => void): void {
    onSignedOut = handler;
}

async function request<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: unknown,
): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const sentToken = token;
    let response: Response;
    let text: string;

    try {
        response = await fetch(`${serverUrl}/api/v1${path}`, {
            method,
            signal: controller.signal,
            headers: {
                Accept: 'application/json',
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        text = await response.text();
    } catch {
        throw new ApiError(
            'No connection to the office. Check your signal, then pull down to refresh before trying again.',
            0,
        );
    } finally {
        clearTimeout(timer);
    }

    let json: { message?: string; errors?: Record<string, string[]> } = {};

    try {
        json = text ? JSON.parse(text) : {};
    } catch {
        // Not JSON (a proxy or error page); handled by the status below.
    }

    if (response.status === 401 && sentToken) {
        onSignedOut();
        throw new ApiError('Please log in again.', 401);
    }

    if (!response.ok) {
        const firstError = Object.values(json.errors ?? {})[0]?.[0];

        throw new ApiError(
            firstError ??
                (response.status < 500 ? json.message : undefined) ??
                'Something went wrong. Please try again.',
            response.status,
        );
    }

    return json as T;
}

type OrderLine = {
    /** A line the order already has. */
    id?: number;
    poultry_type: PoultryType;
    quantity: number;
    unit: Unit;
};

export const api = {
    login: (login: string, password: string) =>
        request<{ token: string; user: User }>('POST', '/login', {
            login,
            password,
            device_name: `Abbasi app (${Platform.OS})`,
        }),
    logout: () => request('POST', '/logout'),
    tasks: () => request<{ data: Tasks }>('GET', '/driver/tasks'),
    collect: (
        id: number,
        data: {
            poultry_type: PoultryType;
            quantity: number;
            unit: Unit;
            on_guarantee?: boolean;
        },
    ) => request('POST', `/driver/pickups/${id}/collect`, data),
    /** Taken on guarantee: what was delivered, kept in the warehouse, died, and went back to the vendor. */
    finishGuarantee: (
        id: number,
        data: {
            poultry_type: PoultryType;
            delivered: number;
            delivered_unit: Unit;
            warehouse: number;
            warehouse_unit: Unit;
            died: number;
            died_unit: Unit;
            given_back: number;
            given_back_unit: Unit;
        },
    ) => request('POST', `/driver/pickups/${id}/guarantee`, data),
    /** The regular customers and the day's rates, for a new order on the way. */
    saleOptions: (tripId: number) =>
        request<{ data: SaleOptions }>(
            'GET',
            `/driver/trips/${tripId}/customers`,
        ),
    /** Sold and handed over on the way. Sent again with the same `client_ref` it is saved once. */
    newOrder: (data: {
        trip_id: number;
        client_ref: string;
        customer_id?: number;
        /** Somebody new. */
        customer?: { name: string; phone: string };
        /** `rate` per kg / piece, before the discount. Left out = the day's rate. */
        items: (OrderLine & { rate?: number })[];
        /** Typed by hand. Left out = by the rate. */
        bill_amount?: number;
        amount_collected: number;
        method: 'cash' | 'easypaisa' | 'jazzcash';
    }) => request('POST', '/driver/orders', data),
    /** The customer wants more, less or another type. */
    changeOrder: (id: number, items: OrderLine[]) =>
        request('PUT', `/driver/orders/${id}`, { items }),
    /** Taken over from another vehicle on the road. */
    receiveTransfer: (
        id: number,
        data: {
            poultry_type: PoultryType;
            /** `quantity` in `unit`, or `weight` in kg on the scale. */
            quantity?: number;
            unit?: Unit;
            weight?: number;
        },
    ) => request('POST', `/driver/transfers/${id}/receive`, data),
    start: (id: number) => request('POST', `/driver/orders/${id}/start`),
    deliver: (
        id: number,
        data: {
            /**
             * What was handed over: `delivered_quantity` in `unit`, or
             * `delivered_weight` in kg on the customer's scale. `nothing_left`:
             * the vehicle had no more, so what is missing is weight loss.
             */
            items: {
                id: number;
                delivered_quantity?: number;
                unit?: Unit;
                delivered_weight?: number;
                nothing_left?: boolean;
                /** With `nothing_left`: the weight loss in kg on the scale, typed by the driver. */
                lost_weight?: number;
                /** Per kg / piece, before the discount. Left out = the order's rate. */
                rate?: number;
            }[];
            /** true = `bill_amount` is the bill; false = by the rate. */
            manual_bill?: boolean;
            bill_amount?: number;
            amount_collected: number;
            method: 'cash' | 'easypaisa' | 'jazzcash';
        },
    ) => request('POST', `/driver/orders/${id}/deliver`, data),
    fail: (id: number, reason: string) =>
        request('POST', `/driver/orders/${id}/fail`, { reason }),
    /* ---- Munshi (accountant) ---- */
    collections: (date: string) =>
        request<CollectionDay>('GET', `/collections?date=${date}`),
    pay: (data: {
        customer_id: number;
        order_id?: number;
        amount: number;
        method: PaymentMethod;
        reference?: string;
        note?: string;
    }) =>
        request<{ receipt: string | null; customer_balance: number }>(
            'POST',
            '/payments',
            data,
        ),
    /**
     * End the trip in one step. `items` = what came off the vehicle into the
     * warehouse, when something was still in it.
     */
    endTrip: (
        id: number,
        items?: {
            poultry_type: PoultryType;
            quantity?: number;
            unit?: Unit;
            /** Instead of quantity: kg on the scale when it came off. */
            weight?: number;
        }[],
    ) =>
        request(
            'POST',
            `/driver/trips/${id}/end`,
            items ? { items } : undefined,
        ),
    returnStock: (data: {
        trip_id: number;
        poultry_type: PoultryType;
        /** `quantity` in `unit`, or `weight` in kg on the scale as it came off the vehicle. */
        quantity?: number;
        unit?: Unit;
        weight?: number;
    }) => request('POST', '/driver/returns', data),
};
