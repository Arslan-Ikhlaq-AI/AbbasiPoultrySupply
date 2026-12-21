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
import {
    deliveryWeight,
    fromBase,
    fromDeliveryWeight,
    parseNumber,
    toBase,
    typeLabel,
    UNIT_LABEL,
    unitFor,
    weighedBase,
} from './format';
import { colors, typeColor } from './theme';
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
        <View style={[styles.badge, { backgroundColor: typeColor(type).soft }]}>
            <Text style={[styles.badgeText, { color: typeColor(type).text }]}>
                {typeLabel(type)}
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

/**
 * A quantity box with the type's unit; broiler is in maund, with the kg under it.
 * With `weigh` broiler can also be typed in kg as it was weighed for the
 * customer or when it came off the vehicle (38 kg a maund): press "kg".
 */
export function QuantityField({
    type,
    value,
    onChange,
    delivery = false,
    weigh = false,
    kgPerMaund,
}: {
    type: PoultryType;
    value: Quantity;
    onChange: (value: Quantity) => void;
    /** For a customer: the kg under a maund is the weight they get (38 kg). */
    delivery?: boolean;
    /** Offer kg on the scale beside maund. */
    weigh?: boolean;
    /** The kg this customer gets for a maund of broiler (38 when left out). */
    kgPerMaund?: number;
}) {
    const amount = parseNumber(value.text);
    const canWeigh = weigh && unitFor(type) === 'maund';

    // The same quantity, said in the other unit.
    const change = (unit: Unit) => {
        if (unit === value.unit) {
            return;
        }

        if (amount === null) {
            return onChange({ ...value, unit });
        }

        const base = weighedBase(type, amount, value.unit, kgPerMaund);

        onChange({
            text: String(
                unit === 'kg'
                    ? deliveryWeight(type, base, kgPerMaund)
                    : fromBase(base, unit),
            ),
            unit,
        });
    };

    return (
        <View style={{ gap: 4 }}>
            <View style={styles.row}>
                <Input
                    value={value.text}
                    onChangeText={(text) => onChange({ ...value, text })}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    accessibilityLabel={`${typeLabel(type)} quantity`}
                    style={{ flex: 1, fontSize: 24, fontWeight: '700' }}
                />
                {canWeigh ? (
                    <View style={styles.unitSwitch}>
                        {(['maund', 'kg'] as const).map((unit) => (
                            <Pressable
                                key={unit}
                                accessibilityRole="radio"
                                accessibilityState={{
                                    checked: value.unit === unit,
                                }}
                                onPress={() => change(unit)}
                                style={[
                                    styles.unitOption,
                                    value.unit === unit && styles.choiceOn,
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.unitOptionText,
                                        value.unit === unit && {
                                            color: colors.white,
                                        },
                                    ]}
                                >
                                    {UNIT_LABEL[unit]}
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                ) : (
                    <Text style={styles.unit}>{UNIT_LABEL[value.unit]}</Text>
                )}
            </View>
            {value.unit === 'maund' && !!amount && (
                <Text style={styles.inKg}>
                    ={' '}
                    {Number(
                        (delivery
                            ? deliveryWeight(type, toBase(amount, 'maund'), kgPerMaund)
                            : toBase(amount, 'maund')
                        ).toFixed(2),
                    )}{' '}
                    kg
                </Text>
            )}
            {canWeigh && value.unit === 'kg' && !!amount && (
                <Text style={styles.inKg}>
                    ={' '}
                    {fromBase(
                        fromDeliveryWeight(type, amount, kgPerMaund),
                        'maund',
                    )}{' '}
                    maund
                </Text>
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
    inKg: { fontSize: 14, color: colors.muted },
    unitSwitch: {
        flexDirection: 'row',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
    },
    unitOption: { paddingHorizontal: 14, paddingVertical: 14 },
    unitOptionText: { fontSize: 16, fontWeight: '700', color: colors.muted },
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
