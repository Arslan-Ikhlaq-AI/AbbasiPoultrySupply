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
import { serverStore, tokenStore } from './src/storage';
import { colors } from './src/theme';

export default function App() {
    // undefined = still looking for a saved login
    const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
    const [devServer, setDevServerState] = useState(false);

    const forget = useCallback(() => {
        setToken(null);
        void tokenStore.clear().catch(() => undefined);
        setSignedIn(false);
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
            .then((token) => {
                setToken(token);
                setSignedIn(token !== null);
            })
            .catch(() => setSignedIn(false));
    }, [forget]);

    const login = async (token: string) => {
        await tokenStore.set(token);
        setToken(token);
        setSignedIn(true);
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
                ) : signedIn ? (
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
