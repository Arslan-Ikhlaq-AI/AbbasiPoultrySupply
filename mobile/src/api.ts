import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { PoultryType, Tasks, Unit, User } from './types';

const SERVER_PORT = 8001;
const TIMEOUT_MS = 20_000;

/** The live server. Release builds (the APK) always talk to this one. */
export const LIVE_SERVER_URL = 'https://app.abbasipoultryservices.com';

/**
 * Where the Laravel server is.
 *
 * Set EXPO_PUBLIC_API_URL (https://your-domain) to choose a server. Otherwise
 * a release build uses the live server, and while developing it is the
 * computer running `npm start`, whose address Expo already knows, on port 8001.
 */
function serverUrl(): string {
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

export const SERVER_URL = serverUrl();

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
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const sentToken = token;
    let response: Response;
    let text: string;

    try {
        response = await fetch(`${SERVER_URL}/api/v1${path}`, {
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

export const api = {
    login: (login: string, password: string) =>
        request<{ token: string; user: User }>('POST', '/login', {
            login,
            password,
            device_name: `Driver app (${Platform.OS})`,
        }),
    logout: () => request('POST', '/logout'),
    tasks: () => request<{ data: Tasks }>('GET', '/driver/tasks'),
    collect: (
        id: number,
        data: { poultry_type: PoultryType; quantity: number; unit: Unit },
    ) => request('POST', `/driver/pickups/${id}/collect`, data),
    start: (id: number) => request('POST', `/driver/orders/${id}/start`),
    deliver: (
        id: number,
        data: {
            items: { id: number; delivered_quantity: number; unit: Unit }[];
            amount_collected: number;
            method: 'cash' | 'online';
        },
    ) => request('POST', `/driver/orders/${id}/deliver`, data),
    fail: (id: number, reason: string) =>
        request('POST', `/driver/orders/${id}/fail`, { reason }),
    returnStock: (data: {
        poultry_type: PoultryType;
        quantity: number;
        unit: Unit;
    }) => request('POST', '/driver/returns', data),
};
