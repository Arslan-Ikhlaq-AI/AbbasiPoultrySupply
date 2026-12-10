import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { KG_PER_MAUND, parseNumber, TYPE_LABEL, UNIT_LABEL, UNITS } from './format';
import { colors, typeColors } from './theme';
import type { PoultryType, Unit } from './types';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({
    name,
    size = 22,
    color = colors.text,
}: {
    name: IconName;
    size?: number;
    color?: string;
}) {
    return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

type Tone = 'primary' | 'good' | 'bad' | 'plain';

const tones: Record<Tone, { background: string; text: string; border: string }> =
    {
        primary: {
            background: colors.navy,
            text: colors.white,
            border: colors.navy,
        },
        good: { background: colors.good, text: colors.white, border: colors.good },
        bad: { background: colors.card, text: colors.bad, border: colors.bad },
        plain: {
            background: colors.card,
            text: colors.text,
            border: colors.border,
        },
    };

/** A big button with an icon and a word. */
export function Button({
    label,
    icon,
    tone = 'primary',
    busy = false,
    disabled = false,
    onPress,
    flex = false,
}: {
    label: string;
    icon?: IconName;
    tone?: Tone;
    busy?: boolean;
    disabled?: boolean;
    onPress: () => void;
    /** Share a row equally with its neighbours. */
    flex?: boolean;
}) {
    const t = tones[tone];
    const off = busy || disabled;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: off, busy }}
            disabled={off}
            onPress={onPress}
            style={({ pressed }) => [
                styles.button,
                { backgroundColor: t.background, borderColor: t.border },
                flex && { flex: 1 },
                (off || pressed) && { opacity: 0.6 },
            ]}
        >
            {busy ? (
                <ActivityIndicator color={t.text} />
            ) : (
                icon && <Icon name={icon} color={t.text} />
            )}
            <Text style={[styles.buttonText, { color: t.text }]}>{label}</Text>
        </Pressable>
    );
}

export function TypeBadge({ type }: { type: PoultryType }) {
    return (
        <View style={[styles.badge, { backgroundColor: typeColors[type].soft }]}>
            <Text style={[styles.badgeText, { color: typeColors[type].text }]}>
                {TYPE_LABEL[type]}
            </Text>
        </View>
    );
}

export function ErrorNote({ message }: { message: string | null }) {
    return message ? (
        <View style={styles.error} accessibilityRole="alert">
            <Icon name="alert-circle" color={colors.bad} />
            <Text style={styles.errorText}>{message}</Text>
        </View>
    ) : null;
}

export function Label({ children }: { children: ReactNode }) {
    return <Text style={styles.label}>{children}</Text>;
}

export function Input(props: ComponentProps<typeof TextInput>) {
    return (
        <TextInput
            placeholderTextColor={colors.muted}
            {...props}
            style={[styles.input, props.style]}
        />
    );
}

/** A row of choices; the chosen one is filled in. */
export function Choices<T extends string>({
    options,
    value,
    onChange,
}: {
    options: { value: T; label: string }[];
    value: T | null;
    onChange: (value: T) => void;
}) {
    return (
        <View style={styles.choices}>
            {options.map((option) => {
                const on = option.value === value;

                return (
                    <Pressable
                        key={option.value}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        onPress={() => onChange(option.value)}
                        style={[styles.choice, on && styles.choiceOn]}
                    >
                        <Text
                            style={[
                                styles.choiceText,
                                on && { color: colors.white },
                            ]}
                        >
                            {option.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

export type Quantity = { text: string; unit: Unit };

/** A quantity box; broiler can switch between kg and maund. */
export function QuantityField({
    type,
    value,
    onChange,
}: {
    type: PoultryType;
    value: Quantity;
    onChange: (value: Quantity) => void;
}) {
    const units = UNITS[type];

    // Changing the unit keeps the same weight: 300 kg becomes 7.5 maund.
    const switchUnit = (unit: Unit) => {
        const amount = parseNumber(value.text);

        if (unit === value.unit) {
            return;
        }

        onChange({
            unit,
            text:
                amount === null
                    ? value.text
                    : String(
                          Number(
                              (unit === 'maund'
                                  ? amount / KG_PER_MAUND
                                  : amount * KG_PER_MAUND
                              ).toFixed(4),
                          ),
                      ),
        });
    };

    return (
        <View style={styles.row}>
            <Input
                value={value.text}
                onChangeText={(text) => onChange({ ...value, text })}
                keyboardType="decimal-pad"
                selectTextOnFocus
                accessibilityLabel={`${TYPE_LABEL[type]} quantity`}
                style={{ flex: 1, fontSize: 24, fontWeight: '700' }}
            />
            {units.length > 1 ? (
                <View style={{ flex: 1 }}>
                    <Choices
                        options={units.map((u) => ({
                            value: u,
                            label: UNIT_LABEL[u],
                        }))}
                        value={value.unit}
                        onChange={switchUnit}
                    />
                </View>
            ) : (
                <Text style={styles.unit}>{UNIT_LABEL[units[0]]}</Text>
            )}
        </View>
    );
}

/** A form that slides over the screen. */
export function Sheet({
    title,
    subtitle,
    onClose,
    children,
}: {
    title: string;
    subtitle?: string;
    onClose: () => void;
    children: ReactNode;
}) {
    return (
        <Modal animationType="slide" onRequestClose={onClose}>
            <SafeAreaProvider>
                <SafeAreaView style={{ flex: 1, backgroundColor: colors.card }}>
                    <KeyboardAvoidingView
                        style={{ flex: 1 }}
                        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                    >
                        <View style={styles.sheetHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.sheetTitle}>{title}</Text>
                                {subtitle && (
                                    <Text style={styles.sheetSubtitle}>
                                        {subtitle}
                                    </Text>
                                )}
                            </View>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Close"
                                onPress={onClose}
                                style={styles.close}
                            >
                                <Icon name="close" size={28} />
                            </Pressable>
                        </View>
                        <ScrollView
                            keyboardShouldPersistTaps="handled"
                            contentContainerStyle={styles.sheetBody}
                        >
                            {children}
                        </ScrollView>
                    </KeyboardAvoidingView>
                </SafeAreaView>
            </SafeAreaProvider>
        </Modal>
    );
}

/**
 * Runs one save at a time and keeps its error message. A second tap while
 * saving does nothing.
 */
export function useSave(): {
    busy: boolean;
    error: string | null;
    fail: (message: string) => void;
    save: (work: () => Promise<unknown>, done: () => void) => Promise<void>;
} {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    return {
        busy,
        error,
        fail: setError,
        save: async (work, done) => {
            if (busy) {
                return;
            }

            setBusy(true);
            setError(null);

            try {
                await work();
                done();
            } catch (e) {
                setError(e instanceof Error ? e.message : 'Please try again.');
            } finally {
                setBusy(false);
            }
        },
    };
}

const styles = StyleSheet.create({
    button: {
        minHeight: 56,
        borderRadius: 14,
        borderWidth: 1.5,
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    buttonText: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
    badge: { borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 },
    badgeText: { fontSize: 14, fontWeight: '700' },
    error: {
        flexDirection: 'row',
        gap: 10,
        alignItems: 'center',
        backgroundColor: colors.badSoft,
        borderRadius: 12,
        padding: 14,
    },
    errorText: { flex: 1, color: colors.bad, fontSize: 16, fontWeight: '600' },
    label: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.text,
        marginBottom: -6,
    },
    input: {
        minHeight: 56,
        minWidth: 0,
        borderWidth: 1.5,
        borderColor: colors.border,
        borderRadius: 12,
        paddingHorizontal: 14,
        fontSize: 18,
        color: colors.text,
        backgroundColor: colors.card,
    },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: {
        minHeight: 56,
        flexGrow: 1,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 10,
    },
    choiceOn: { backgroundColor: colors.navy, borderColor: colors.navy },
    choiceText: { fontSize: 16, fontWeight: '700', color: colors.text },
    row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    unit: { fontSize: 18, fontWeight: '700', color: colors.muted, minWidth: 44 },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        padding: 18,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    sheetTitle: { fontSize: 24, fontWeight: '800', color: colors.text },
    sheetSubtitle: { fontSize: 16, color: colors.muted, marginTop: 2 },
    close: { padding: 6 },
    sheetBody: { padding: 18, gap: 16 },
});
