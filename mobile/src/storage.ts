import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'abbasi-token';
const SERVER_KEY = 'abbasi-server';

/*
| The login token is kept in the phone's secure storage (Keychain / Keystore).
| The browser preview has no such storage, so there it lasts for the tab only.
*/
export const tokenStore = {
    async get(): Promise<string | null> {
        return Platform.OS === 'web'
            ? sessionStorage.getItem(KEY)
            : SecureStore.getItemAsync(KEY);
    },
    async set(token: string): Promise<void> {
        if (Platform.OS === 'web') {
            sessionStorage.setItem(KEY, token);
        } else {
            await SecureStore.setItemAsync(KEY, token);
        }
    },
    async clear(): Promise<void> {
        if (Platform.OS === 'web') {
            sessionStorage.removeItem(KEY);
        } else {
            await SecureStore.deleteItemAsync(KEY);
        }
    },
};

/*
| Which server the app talks to: 'dev' after the 5-tap switch, otherwise
| nothing (the normal, live server). Kept for good on the phone.
*/
export const serverStore = {
    async isDev(): Promise<boolean> {
        const value =
            Platform.OS === 'web'
                ? localStorage.getItem(SERVER_KEY)
                : await SecureStore.getItemAsync(SERVER_KEY);

        return value === 'dev';
    },
    async setDev(dev: boolean): Promise<void> {
        if (Platform.OS === 'web') {
            if (dev) {
                localStorage.setItem(SERVER_KEY, 'dev');
            } else {
                localStorage.removeItem(SERVER_KEY);
            }
        } else if (dev) {
            await SecureStore.setItemAsync(SERVER_KEY, 'dev');
        } else {
            await SecureStore.deleteItemAsync(SERVER_KEY);
        }
    },
};
