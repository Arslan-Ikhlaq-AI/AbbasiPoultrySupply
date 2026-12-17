import { useRef, useState } from 'react';
import {
    Alert,
    Image,
    Pressable,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
} from 'react-native';
import {
    api,
    ApiError,
    DEV_SERVER_URL,
    getServerUrl,
    isDevServer,
    LIVE_SERVER_URL,
    setToken,
} from '../api';
import { colors } from '../theme';
import type { AppRole } from '../types';
import { Button, ErrorNote, Input, Label, useSave } from '../ui';

/** Taps on the logo, each within this long of the last, to switch servers. */
const SECRET_TAPS = 5;
const TAP_GAP_MS = 1500;

export function LoginScreen({
    onLogin,
    onSwitchServer,
}: {
    onLogin: (token: string, role: AppRole) => Promise<void>;
    onSwitchServer: (dev: boolean) => Promise<void>;
}) {
    const taps = useRef({ count: 0, last: 0 });

    const tapLogo = () => {
        const now = Date.now();
        const t = taps.current;

        t.count = now - t.last > TAP_GAP_MS ? 1 : t.count + 1;
        t.last = now;

        if (t.count < SECRET_TAPS) {
            return;
        }

        t.count = 0;

        const toDev = !isDevServer();
        const host = (toDev ? DEV_SERVER_URL : LIVE_SERVER_URL).replace(
            'https://',
            '',
        );

        Alert.alert(
            toDev ? 'Switch to dev server?' : 'Switch to live server?',
            toDev
                ? `You are now switching to the dev domain. The app will point to ${host} (test data, not live).`
                : `You are now switching back to the live domain. The app will point to ${host}.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: toDev ? 'Switch to dev' : 'Switch to live',
                    style: toDev ? 'destructive' : 'default',
                    onPress: () => void onSwitchServer(toDev),
                },
            ],
        );
    };

    const { busy, error, fail, save } = useSave();
    const [login, setLogin] = useState('');
    const [password, setPassword] = useState('');

    const submit = () => {
        if (login.trim() === '' || password === '') {
            return fail('Enter your phone number and password.');
        }

        void save(
            async () => {
                const { token, user } = await api.login(login.trim(), password);

                if (user.role !== 'driver' && user.role !== 'accountant') {
                    // Give the token back: other office staff use the web app.
                    setToken(token);
                    await api.logout().catch(() => undefined);
                    setToken(null);

                    throw new ApiError(
                        'This app is for drivers and the Munshi. Please use the web app.',
                        403,
                    );
                }

                await onLogin(token, user.role);
            },
            () => undefined,
        );
    };

    return (
        <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.body}
            >
                <Pressable onPress={tapLogo} style={styles.logoTap}>
                    <Image
                        source={require('../../assets/logo-mark.png')}
                        style={styles.logo}
                        resizeMode="contain"
                        accessibilityLabel="Abbasi Poultry Supply"
                    />
                </Pressable>
                <Text style={styles.title}>Abbasi Poultry Supply</Text>
                <Text style={styles.subtitle}>Driver & Munshi app</Text>

                <Label>Phone number or email</Label>
                <Input
                    value={login}
                    onChangeText={setLogin}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="username"
                    placeholder="0300 1234567"
                    accessibilityLabel="Phone number or email"
                />
                <Label>Password</Label>
                <Input
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete="current-password"
                    onSubmitEditing={submit}
                    accessibilityLabel="Password"
                />
                <ErrorNote message={error} />
                <Button
                    label="Log in"
                    icon="login"
                    busy={busy}
                    onPress={submit}
                />
                {(__DEV__ || isDevServer()) && (
                    <Text style={styles.server}>{getServerUrl()}</Text>
                )}
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    body: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: 24,
        gap: 16,
        width: '100%',
        maxWidth: 480,
        alignSelf: 'center',
    },
    logoTap: { alignSelf: 'center' },
    logo: { width: 127, height: 110 },
    title: {
        fontSize: 26,
        fontWeight: '800',
        textAlign: 'center',
        color: colors.text,
    },
    subtitle: {
        fontSize: 17,
        textAlign: 'center',
        color: colors.muted,
        marginTop: -10,
        marginBottom: 10,
    },
    server: { textAlign: 'center', color: colors.muted, fontSize: 12 },
});
