import { StyleSheet, Text, View } from 'react-native';
import {
    deliveryWeight,
    MAUND_KG,
    slashQuantity,
    timeLabel,
    typeLabel,
    unitFor,
} from '../format';
import { colors, typeColor } from '../theme';
import type {
    PoultryType,
    StockStep,
    TypeStock,
    VehicleStock as Stock,
} from '../types';
import { ErrorNote, Icon, TypeBadge } from '../ui';
import type { IconName } from '../ui';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

const SHORT_MESSAGE =
    'More was delivered than was collected or loaded. Tell the office.';

/** What is in the vehicle now, how each type adds up, and what was left after every order. */
export function VehicleStockView({ stock }: { stock: Stock }) {
    const rows = stock.types.filter(
        (row) =>
            row.to_collect > 0 ||
            row.to_deliver > 0 ||
            stock.steps.some((step) =>
                step.left.some((l) => l.poultry_type === row.poultry_type),
            ),
    );

    return (
        <>
            <View style={styles.card}>
                <View style={styles.titleRow}>
                    <Icon name="truck" size={26} color={colors.orange} />
                    <Text style={styles.title}>In your vehicle now</Text>
                </View>
                <View style={styles.tiles}>
                    {stock.types.map((row) => (
                        <Tile key={row.poultry_type} row={row} />
                    ))}
                </View>
                {rows.length === 0 && (
                    <Text style={styles.muted}>Nothing in the vehicle yet.</Text>
                )}
            </View>

            {rows.map((row) => (
                <TypeTotals key={row.poultry_type} row={row} />
            ))}

            {stock.steps.length > 0 && (
                <Text style={styles.heading}>Left after every order</Text>
            )}
            {stock.steps.map((step) => (
                <Step key={step.id} step={step} />
            ))}
        </>
    );
}

function Tile({ row }: { row: TypeStock }) {
    const broiler = unitFor(row.poultry_type) === 'maund';
    const tone = typeColor(row.poultry_type);
    const short = row.on_vehicle < 0;

    return (
        <View
            style={[
                styles.tile,
                broiler && styles.wideTile,
                { backgroundColor: short ? colors.badSoft : tone.soft },
            ]}
        >
            <View style={styles.between}>
                <TypeName type={row.poultry_type} short={short} />
                {broiler && <Text style={styles.unitHeading}>{MAUND_KG}</Text>}
            </View>
            <Text
                style={[styles.tileValue, short && { color: colors.bad }]}
                numberOfLines={1}
                adjustsFontSizeToFit
            >
                {slashQuantity(
                    row.poultry_type,
                    row.on_vehicle,
                    deliveryWeight(row.poultry_type, row.on_vehicle),
                )}
            </Text>
        </View>
    );
}

function TypeName({ type, short }: { type: PoultryType; short: boolean }) {
    return (
        <Text
            style={[
                styles.tileName,
                { color: short ? colors.bad : typeColor(type).text },
            ]}
        >
            {typeLabel(type)}
        </Text>
    );
}

function TypeTotals({ row }: { row: TypeStock }) {
    const type = row.poultry_type;
    const short = row.on_vehicle < 0;
    // Missing from a server that is older than the app.
    const standardLoss = row.standard_loss ?? 0;
    const lostWeight = row.lost_weight ?? deliveryWeight(type, row.lost);

    return (
        <View style={styles.box}>
            <View style={styles.titleRow}>
                <TypeBadge type={type} />
                {unitFor(type) === 'maund' && (
                    <Text style={[styles.unitHeading, styles.atEnd]}>{MAUND_KG}</Text>
                )}
            </View>
            <Line label="Collected from vendors" type={type} sign="+" value={row.collected} always />
            <Line label="Loaded from warehouse" type={type} sign="+" value={row.loaded} always />
            <Line label="Taken over from another driver" type={type} sign="+" value={row.taken_over} delivery />
            {standardLoss > 0 && (
                <View style={styles.between}>
                    <Text style={styles.lineLabel}>Weight loss on the way</Text>
                    <Text style={styles.lineValue}>− {number.format(standardLoss)} kg</Text>
                </View>
            )}
            <Line label="Delivered" type={type} sign="−" value={row.delivered} weight={row.delivered_weight} always delivery />
            <Line label="Brought back to warehouse" type={type} sign="−" value={row.returned} delivery />
            <Line label="Given back to vendor" type={type} sign="−" value={row.vendor_return ?? 0} delivery />
            <Line label="Lost" type={type} sign="−" value={row.lost} weight={row.lost_weight} delivery />
            <Line label="Given to another driver" type={type} sign="−" value={row.handed_over} delivery />
            <View style={[styles.between, styles.total]}>
                <Text style={styles.totalText}>Left in vehicle</Text>
                <Text style={[styles.totalText, short && { color: colors.bad }]}>
                    {slashQuantity(type, row.on_vehicle, deliveryWeight(type, row.on_vehicle))}
                </Text>
            </View>
            <Line label="Still to collect" type={type} value={row.to_collect} />
            <Line label="Still to deliver" type={type} value={row.to_deliver} weight={row.to_deliver_weight} delivery />
            {unitFor(type) !== 'piece' && standardLoss + lostWeight > 0 && (
                <View style={styles.between}>
                    <Text style={styles.totalText}>Weight loss in all</Text>
                    <Text style={styles.totalText}>
                        {number.format(Number((standardLoss + lostWeight).toFixed(2)))} kg
                    </Text>
                </View>
            )}
            {type === 'broiler' && (
                <Text style={styles.muted}>
                    1 maund of broiler is 40 kg from the vendor. The kg to the
                    customer is set for each customer.
                </Text>
            )}
            {short && <ErrorNote message={SHORT_MESSAGE} />}
        </View>
    );
}

/**
 * One figure; left out when it is zero, unless it is always worth saying.
 * With `delivery` it went (or goes) to customers, so broiler shows the weight
 * they get: `weight` from the server, or else 38 kg a maund.
 */
function Line({
    label,
    type,
    value,
    weight,
    sign = '',
    always = false,
    delivery = false,
    heading = false,
}: {
    label: string;
    type: PoultryType;
    value: number;
    weight?: number;
    sign?: '+' | '−' | '';
    always?: boolean;
    delivery?: boolean;
    /** Says "Maund / Kg" beside the label, where no heading stands above. */
    heading?: boolean;
}) {
    if (value === 0 && !always) {
        return null;
    }

    return (
        <View style={styles.between}>
            <Text style={styles.lineLabel}>
                {label}
                {heading && unitFor(type) === 'maund' && (
                    <Text style={styles.unitHeading}>{`  ${MAUND_KG}`}</Text>
                )}
            </Text>
            <Text style={styles.lineValue}>
                {value === 0 ? '' : sign && `${sign} `}
                {slashQuantity(
                    type,
                    value,
                    delivery ? (weight ?? deliveryWeight(type, value)) : value,
                )}
            </Text>
        </View>
    );
}

const STEPS: Record<StockStep['kind'], { label: string; icon: IconName }> = {
    collected: { label: 'Collected', icon: 'store' },
    loaded: { label: 'Loaded from warehouse', icon: 'warehouse' },
    taken_over: { label: 'Taken over from another driver', icon: 'account-switch' },
    delivered: { label: 'Delivered', icon: 'check-circle' },
    returned: { label: 'Brought back to warehouse', icon: 'keyboard-return' },
    loss: { label: 'Lost', icon: 'alert-circle' },
    vendor_return: { label: 'Given back to vendor', icon: 'keyboard-return' },
    handed_over: { label: 'Given to another driver', icon: 'account-switch' },
};

function Step({ step }: { step: StockStep }) {
    // A kind this build does not know yet is shown by its own name.
    const { label, icon } = STEPS[step.kind] ?? {
        label: step.kind,
        icon: 'circle-medium' as const,
    };

    return (
        <View style={styles.box}>
            <View style={styles.stepTop}>
                <Icon
                    name={icon}
                    color={step.kind === 'delivered' ? colors.good : colors.navy}
                />
                <View style={{ flex: 1 }}>
                    <Text style={styles.stepName}>{step.name ?? label}</Text>
                    <Text style={styles.muted}>
                        {[step.name && label, step.at && timeLabel(step.at)]
                            .filter(Boolean)
                            .join(' · ')}
                    </Text>
                </View>
            </View>
            {step.changes.map((change, i) => (
                <View key={i} style={styles.between}>
                    <TypeBadge type={change.poultry_type} />
                    {unitFor(change.poultry_type) === 'maund' && (
                        <Text style={[styles.unitHeading, { flex: 1 }]}>{MAUND_KG}</Text>
                    )}
                    <Text
                        style={[
                            styles.change,
                            {
                                color:
                                    change.quantity < 0
                                        ? colors.bad
                                        : colors.good,
                            },
                        ]}
                    >
                        {change.quantity < 0 ? '−' : '+'}{' '}
                        {slashQuantity(
                            change.poultry_type,
                            Math.abs(change.quantity),
                            step.kind === 'collected' || step.kind === 'loaded'
                                ? Math.abs(change.quantity)
                                : (change.weight ??
                                      deliveryWeight(
                                          change.poultry_type,
                                          Math.abs(change.quantity),
                                      )),
                        )}
                    </Text>
                </View>
            ))}
            <View style={styles.left}>
                <Text style={styles.leftTitle}>Left in vehicle</Text>
                {step.left.map((left) => (
                    <Line
                        key={left.poultry_type}
                        label={typeLabel(left.poultry_type)}
                        type={left.poultry_type}
                        value={left.quantity}
                        always
                        delivery
                        heading
                    />
                ))}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: colors.orange,
        padding: 16,
        gap: 12,
    },
    between: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
    title: { fontSize: 20, fontWeight: '800', color: colors.text },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: {
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: '40%',
        borderRadius: 12,
        padding: 10,
        minWidth: 0,
    },
    wideTile: { flexBasis: '100%' },
    tileName: { fontSize: 14, fontWeight: '700' },
    tileValue: { fontSize: 24, fontWeight: '800', color: colors.text },
    unitHeading: { fontSize: 14, fontWeight: '700', color: colors.muted },
    atEnd: { marginLeft: 'auto' },
    muted: { fontSize: 15, color: colors.muted },
    heading: {
        fontSize: 20,
        fontWeight: '800',
        color: colors.text,
        marginTop: 6,
    },
    box: {
        backgroundColor: colors.card,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        gap: 10,
    },
    lineLabel: { fontSize: 16, color: colors.muted, flexShrink: 1 },
    lineValue: { fontSize: 16, fontWeight: '700', color: colors.text },
    total: {
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingTop: 10,
    },
    totalText: { fontSize: 17, fontWeight: '800', color: colors.text },
    stepTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepName: { fontSize: 18, fontWeight: '800', color: colors.text },
    change: { fontSize: 17, fontWeight: '800' },
    left: {
        backgroundColor: colors.background,
        borderRadius: 12,
        padding: 12,
        gap: 6,
    },
    leftTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
});
