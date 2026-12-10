import { useState } from 'react';
import {
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
} from 'react-native';
import { api, ApiError, SERVER_URL, setToken } from '../api';
import { colors } from '../theme';
import { Button, ErrorNote, Input, Label, useSave } from '../ui';

export function LoginScreen({
    onLogin,
}: {
    onLogin: (token: string) => Promise<void>;
}) {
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

                if (user.role !== 'driver') {
                    // Give the token back: office staff use the web app.
                    setToken(token);
                    await api.logout().catch(() => undefined);
                    setToken(null);

                    throw new ApiError(
                        'This app is for drivers. Please use the web app.',
                        403,
                    );
                }

                await onLogin(token);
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
                <Image
                    source={require('../../assets/logo-mark.png')}
                    style={styles.logo}
                    resizeMode="contain"
                    accessibilityLabel="Abbasi Poultry Supply"
                />
                <Text style={styles.title}>Abbasi Poultry Supply</Text>
                <Text style={styles.subtitle}>Driver app</Text>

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
                {__DEV__ && <Text style={styles.server}>{SERVER_URL}</Text>}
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
    logo: { width: 96, height: 96, alignSelf: 'center' },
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
