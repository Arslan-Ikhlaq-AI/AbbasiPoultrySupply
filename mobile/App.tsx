import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
    api,
    getServerUrl,
    setDevServer,
    setSignedOutHandler,
    setToken,
} from './src/api';
import { LoginScreen } from './src/screens/LoginScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { CollectionsScreen } from './src/screens/CollectionsScreen';
import { roleStore, serverStore, tokenStore } from './src/storage';
import { colors } from './src/theme';
import type { AppRole } from './src/types';

export default function App() {
    // undefined = still looking for a saved login; null = signed out.
    // The role picks the screens: the driver's or the Munshi's.
    const [signedIn, setSignedIn] = useState<AppRole | null | undefined>(
        undefined,
    );
    const [devServer, setDevServerState] = useState(false);

    const forget = useCallback(() => {
        setToken(null);
        void tokenStore.clear().catch(() => undefined);
        setSignedIn(null);
    }, []);

    useEffect(() => {
        setSignedOutHandler(forget);

        serverStore
            .isDev()
            .catch(() => false)
            .then((dev) => {
                setDevServer(dev);
                setDevServerState(dev);
                return tokenStore.get();
            })
            .then(async (token) => {
                setToken(token);
                setSignedIn(token === null ? null : await roleStore.get());
            })
            .catch(() => setSignedIn(null));
    }, [forget]);

    const login = async (token: string, role: AppRole) => {
        await tokenStore.set(token);
        await roleStore.set(role);
        setToken(token);
        setSignedIn(role);
    };

    const switchServer = async (dev: boolean) => {
        setDevServer(dev);
        setDevServerState(dev);
        await serverStore.setDev(dev).catch(() => undefined);
    };

    const logout = () => {
        // Tell the server if we can; the phone forgets the login either way.
        void api.logout().catch(() => undefined);
        forget();
    };

    return (
        <SafeAreaProvider>
            <SafeAreaView
                style={{ flex: 1, backgroundColor: colors.background }}
            >
                <StatusBar style="dark" />
                {devServer && (
                    <Text style={styles.devBanner}>
                        DEV SERVER · {getServerUrl().replace('https://', '')}
                    </Text>
                )}
                {signedIn === undefined ? (
                    <ActivityIndicator
                        style={{ flex: 1 }}
                        size="large"
                        color={colors.navy}
                    />
                ) : signedIn === 'accountant' ? (
                    <CollectionsScreen onLogout={logout} />
                ) : signedIn === 'driver' ? (
                    <TodayScreen onLogout={logout} />
                ) : (
                    <LoginScreen
                        onLogin={login}
                        onSwitchServer={switchServer}
                    />
                )}
            </SafeAreaView>
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    devBanner: {
        backgroundColor: colors.orange,
        color: colors.white,
        fontWeight: '800',
        fontSize: 13,
        textAlign: 'center',
        paddingVertical: 6,
    },
});
