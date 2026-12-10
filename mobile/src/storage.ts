import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'abbasi-token';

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
