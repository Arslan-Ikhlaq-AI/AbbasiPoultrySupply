import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, setSignedOutHandler, setToken } from './src/api';
import { LoginScreen } from './src/screens/LoginScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { tokenStore } from './src/storage';
import { colors } from './src/theme';

export default function App() {
    // undefined = still looking for a saved login
    const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);

    const forget = useCallback(() => {
        setToken(null);
        void tokenStore.clear().catch(() => undefined);
        setSignedIn(false);
    }, []);

    useEffect(() => {
        setSignedOutHandler(forget);

        tokenStore
            .get()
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
                {signedIn === undefined ? (
                    <ActivityIndicator
                        style={{ flex: 1 }}
                        size="large"
                        color={colors.navy}
                    />
                ) : signedIn ? (
                    <TodayScreen onLogout={logout} />
                ) : (
                    <LoginScreen onLogin={login} />
                )}
            </SafeAreaView>
        </SafeAreaProvider>
    );
}
