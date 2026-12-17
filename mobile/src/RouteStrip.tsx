import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import {
    AccessibilityInfo,
    Animated,
    Easing,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { isFinished } from './format';
import { colors } from './theme';
import type { Order } from './types';
import { Icon } from './ui';

const STOP = 44;
const GAP = 40;
const PADDING = 16;

/**
 * The trip's route as a road with numbered stops. The truck waits in front of
 * the next stop and drives on when a stop is finished.
 */
export function RouteStrip({ orders }: { orders: Order[] }) {
    const next = orders.findIndex((order) => !isFinished(order.status));
    const driving = orders[next]?.status === 'in_transit';
    // Half-way along the piece of road in front of the next stop (or at the end).
    const place = next < 0 ? orders.length : next;
    const target = PADDING + place * (STOP + GAP) + GAP / 2;

    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const [truck] = useState(() => new Animated.Value(target));
    const [pulse] = useState(() => new Animated.Value(0));

    useEffect(() => {
        Animated.timing(truck, {
            toValue: target,
            duration: 900,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
        }).start();
        scroll.current?.scrollTo({ x: Math.max(0, target - 120) });
    }, [target, truck]);

    useEffect(() => {
        let stopped = false;
        const loop = Animated.loop(
            Animated.timing(pulse, {
                toValue: 1,
                duration: 1600,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }),
        );

        void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
            if (!reduced && !stopped) {
                loop.start();
            }
        });

        return () => {
            stopped = true;
            loop.stop();
        };
    }, [pulse]);

    const done = orders.filter((order) => isFinished(order.status)).length;

    return (
        <View
            style={styles.ground}
            accessible
            accessibilityLabel={`Route: ${done} of ${orders.length} stops done`}
        >
            <ScrollView
                ref={scroll}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.row}
            >
                {orders.map((order, i) => {
                    const finished = isFinished(order.status);
                    const failed = order.status === 'failed';
                    const current = i === next;

                    return (
                        <View key={order.id} style={styles.piece}>
                            <View
                                style={[
                                    styles.road,
                                    (finished || (current && driving)) &&
                                        styles.roadDone,
                                ]}
                            />
                            {current && (
                                <Animated.View
                                    style={[
                                        styles.pulse,
                                        {
                                            opacity: pulse.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.6, 0],
                                            }),
                                            transform: [
                                                {
                                                    scale: pulse.interpolate({
                                                        inputRange: [0, 1],
                                                        outputRange: [1, 1.6],
                                                    }),
                                                },
                                            ],
                                        },
                                    ]}
                                />
                            )}
                            <View
                                style={[
                                    styles.stop,
                                    current && styles.current,
                                    finished && {
                                        backgroundColor: failed
                                            ? colors.bad
                                            : colors.good,
                                        borderColor: failed
                                            ? colors.bad
                                            : colors.good,
                                    },
                                ]}
                            >
                                {finished ? (
                                    <Icon
                                        name={failed ? 'close' : 'check'}
                                        color={colors.white}
                                    />
                                ) : (
                                    <Text
                                        style={[
                                            styles.number,
                                            current && { color: colors.white },
                                        ]}
                                    >
                                        {order.stop_number ?? i + 1}
                                    </Text>
                                )}
                            </View>
                        </View>
                    );
                })}
                <View style={styles.piece}>
                    <View
                        style={[styles.road, next < 0 && styles.roadDone]}
                    />
                    <View style={[styles.stop, styles.finish]}>
                        <Icon name="flag-checkered" color={colors.white} />
                    </View>
                </View>

                <Animated.View
                    style={[
                        styles.truck,
                        { transform: [{ translateX: truck }] },
                    ]}
                >
                    <Icon name="truck" size={22} color={colors.white} />
                </Animated.View>
            </ScrollView>
        </View>
    );
}

const TRUCK = 32;

const styles = StyleSheet.create({
    ground: {
        backgroundColor: '#eaf3ec',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
    },
    row: { alignItems: 'center', padding: PADDING },
    piece: { flexDirection: 'row', alignItems: 'center' },
    road: { width: GAP, height: 12, backgroundColor: '#3a4665' },
    roadDone: { backgroundColor: colors.orange },
    stop: {
        width: STOP,
        height: STOP,
        borderRadius: STOP / 2,
        borderWidth: 3,
        borderColor: '#b9c3d8',
        backgroundColor: colors.card,
        alignItems: 'center',
        justifyContent: 'center',
    },
    current: { backgroundColor: colors.orange, borderColor: colors.white },
    finish: { backgroundColor: colors.navy, borderColor: colors.navy },
    number: { fontSize: 18, fontWeight: '800', color: colors.muted },
    pulse: {
        position: 'absolute',
        right: 0,
        width: STOP,
        height: STOP,
        borderRadius: STOP / 2,
        backgroundColor: colors.orange,
    },
    truck: {
        position: 'absolute',
        left: -TRUCK / 2,
        top: PADDING + (STOP - TRUCK) / 2,
        width: TRUCK,
        height: TRUCK,
        borderRadius: 10,
        backgroundColor: colors.navy,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
