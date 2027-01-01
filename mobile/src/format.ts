import type {
    Order,
    OrderStatus,
    Pickup,
    PoultryType,
    Transfer,
    TypeStock,
    Unit,
} from './types';

/** A maund when it is bought, and in every number the server sends. */
export const KG_PER_MAUND = 40;

/**
 * A maund of broiler when it is handed to the customer: 2 kg of every maund is
 * the standard weight loss on the way. The customer pays for the full maund,
 * so quantities stay at 40 kg per maund; only the weight shown is lighter.
 * Some customers get another weight: it comes with each order line as
 * `kg_per_maund`, and is given to the functions here.
 */
export const DELIVERY_KG_PER_MAUND = 38;

export function weightRule(kgPerMaund: number = DELIVERY_KG_PER_MAUND): string {
    return `1 maund of broiler is ${KG_PER_MAUND} kg from the vendor and ${kgPerMaund} kg to the customer.`;
}

export const TYPE_LABEL: Record<PoultryType, string> = {
    broiler: 'Broiler',
    breeder: 'Breeder',
    layer: 'Layer',
};

export const UNIT_LABEL: Record<Unit, string> = {
    kg: 'kg',
    maund: 'maund',
    piece: 'pcs',
};

/** The unit each type is dealt in: broiler only in maund. The server converts to kg. */
export const TRADE_UNIT: Record<PoultryType, Unit> = {
    broiler: 'maund',
    breeder: 'kg',
    layer: 'piece',
};

/**
 * The unit for a type. A type this build does not know (the server gained one
 * before the app was updated) falls back to kg instead of crashing the screen.
 */
export function unitFor(type: string): Unit {
    return TRADE_UNIT[type as PoultryType] ?? 'kg';
}

/** Label for a type, or the raw value for a type this build does not know. */
export function typeLabel(type: string): string {
    return TYPE_LABEL[type as PoultryType] ?? type;
}

// 3 decimals: one kg is 0.025 maund.
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

export function rupees(amount: number): string {
    return `Rs ${number.format(Math.round(amount))}`;
}

/** A stored quantity the way people deal: "10 maund (400 kg)", "50 kg", "40 pcs" */
export function quantity(type: PoultryType, value: number | null): string {
    return withWeight(type, value ?? 0, value ?? 0);
}

/** For a customer, with the weight they get: "10 maund (380 kg)". */
export function deliveryQuantity(
    type: PoultryType,
    value: number | null,
    kgPerMaund?: number,
): string {
    return withWeight(
        type,
        value ?? 0,
        deliveryWeight(type, value ?? 0, kgPerMaund),
    );
}

/** What the customer gets on the scale for a stored quantity: 400 of broiler is 380 kg. */
export function deliveryWeight(
    type: PoultryType,
    value: number,
    kgPerMaund: number = DELIVERY_KG_PER_MAUND,
): number {
    return unitFor(type) === 'maund'
        ? Number(((value * kgPerMaund) / KG_PER_MAUND).toFixed(2))
        : value;
}

/** The other way: kg on the scale after the road, as it is stored. 38 kg of broiler is 40 (one maund). */
export function fromDeliveryWeight(
    type: PoultryType,
    kg: number,
    kgPerMaund: number = DELIVERY_KG_PER_MAUND,
): number {
    return unitFor(type) === 'maund'
        ? Number(((kg * KG_PER_MAUND) / kgPerMaund).toFixed(2))
        : kg;
}

/**
 * What a driver typed for a delivery or when unloading, as it is stored.
 * Broiler typed in kg is weight on the scale, 38 kg a maund or this customer's own.
 */
export function weighedBase(
    type: PoultryType,
    amount: number,
    unit: Unit,
    kgPerMaund?: number,
): number {
    return unit === 'kg'
        ? fromDeliveryWeight(type, amount, kgPerMaund)
        : toBase(amount, unit);
}

/** Said over figures from slashQuantity(). */
export const MAUND_KG = 'Maund / Kg';

/** Broiler as maund / kg, "10 / 400", under a MAUND_KG heading. Other types keep their unit. */
export function slashQuantity(type: PoultryType, value: number, kg: number): string {
    const unit = unitFor(type);

    return unit === 'maund'
        ? `${number.format(fromBase(value, unit))} / ${number.format(kg)}`
        : withWeight(type, value, kg);
}

export function withWeight(type: PoultryType, amount: number, kg: number): string {
    const unit = unitFor(type);
    const text = `${number.format(fromBase(amount, unit))} ${UNIT_LABEL[unit]}`;

    return unit === 'maund' && amount > 0
        ? `${text} (${number.format(kg)} kg)`
        : text;
}

/** A stored quantity (kg / pieces) in `unit`: 10 kg is 0.25 maund. */
export function fromBase(value: number, unit: Unit): number {
    return unit === 'maund' ? Number((value / KG_PER_MAUND).toFixed(5)) : value;
}

/** What a person typed ("1,200.5"), or null when it is not a number of zero or more. */
export function parseNumber(text: string): number | null {
    const clean = text.replace(/,/g, '').trim();

    if (!/^\d*\.?\d+$|^\d+\.$/.test(clean)) {
        return null;
    }

    return Number(clean);
}

/** A typed quantity in kg / pieces. */
export function toBase(value: number, unit: Unit): number {
    return unit === 'maund' ? value * KG_PER_MAUND : value;
}

/** Where to collect: the farm the vendor named, or else the vendor's own place. */
export function pickupPlace({ farm, vendor }: Pickup): string {
    return (
        [farm?.name, farm?.address].filter(Boolean).join(', ') ||
        (vendor.location ?? '')
    );
}

export function isFinished(status: OrderStatus): boolean {
    return ['delivered', 'partially_delivered', 'failed', 'cancelled'].includes(
        status,
    );
}

/** "2026-12-02" -> "Wednesday, 2 December" */
export function dayLabel(date: string): string {
    const [y, m, d] = date.split('-').map(Number);

    return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });
}

/** "2026-12-02T14:05:00+05:00" -> "2:05 pm" */
export function timeLabel(at: string): string {
    return new Date(at).toLocaleTimeString('en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

/** A local date as "2026-12-02". */
export function isoDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Today", "Tomorrow", or "4 Dec" for any other day. */
export function dayName(date: string, today: string): string {
    if (date === today) {
        return 'Today';
    }

    if (date === addDays(today, 1)) {
        return 'Tomorrow';
    }

    const [y, m, d] = date.split('-').map(Number);

    return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
    });
}

/** "2026-12-02" moved by a number of days. */
export function addDays(date: string, days: number): string {
    const [y, m, d] = date.split('-').map(Number);

    return isoDate(new Date(y, m - 1, d + days));
}

export const METHOD_LABEL: Record<
    'cash' | 'easypaisa' | 'jazzcash' | 'bank' | 'online' | 'cheque',
    string
> = {
    cash: 'Cash',
    easypaisa: 'Easypaisa',
    jazzcash: 'JazzCash',
    online: 'JazzCash / Easypaisa',
    bank: 'Bank',
    cheque: 'Cheque',
};

/** How much more (above zero) or less than the order a finished stop got. */
export function deliveredGap(order: Order, item: Order['items'][number]): number {
    const got = order.status === 'failed' ? 0 : (item.delivered_quantity ?? 0);
    const gap = got - item.quantity;

    // A few grams of rounding between maund and kg are not a difference.
    return Math.abs(gap) > 0.02 ? gap : 0;
}

/**
 * What to tell the driver when the vehicle has more or less than this order:
 * an earlier customer got a bit extra, so less is left for this one, or they
 * took less. Null when it fits. More is only said at the last stop for the
 * type: before it, the rest belongs to the next customers.
 */
export function vehicleGapText(
    order: Order,
    stock: TypeStock | undefined,
    others: Order[],
): string | null {
    const lines = order.items.filter(
        (i) => i.poultry_type === stock?.poultry_type,
    );

    if (stock === undefined || stock.on_vehicle < 0.01 || lines.length === 0) {
        return null;
    }

    const type = stock.poultry_type;
    const ordered = lines.reduce((sum, i) => sum + i.quantity, 0);
    const gap = stock.on_vehicle - ordered;

    if (
        Math.abs(gap) <= 0.02 ||
        (gap > 0 && stock.to_deliver - ordered > 0.02)
    ) {
        return null;
    }

    const word = gap < 0 ? 'less' : 'more';
    const because = others
        .filter((o) => o.id !== order.id && isFinished(o.status))
        .map((o) => ({
            name: o.customer.name,
            gap: o.items
                .filter((i) => i.poultry_type === type)
                .reduce((sum, i) => sum + deliveredGap(o, i), 0),
        }))
        .filter((o) => (gap < 0 ? o.gap > 0 : o.gap < 0))
        .map(
            (o) =>
                `${o.name} got ${plainQuantity(type, Math.abs(o.gap))} ${gap < 0 ? 'more' : 'less'} than ordered.`,
        );

    // Given at an earlier stop for another driver: less now, but not this driver's loss.
    const forOthers =
        gap > 0
            ? []
            : others.flatMap((o) =>
                  (o.split?.gives ?? [])
                      .filter((c) => c.poultry_type === type && c.given)
                      .map(
                          (c) =>
                              `${plainQuantity(type, c.given ?? 0)} was given to ${o.customer.name} for ${c.driver ?? 'another driver'}. That is not your own loss.`,
                      ),
              );

    return [
        `The vehicle has ${deliveryQuantity(type, Math.abs(gap), lines[0].kg_per_maund)} ${word} than this order.`,
        ...because,
        ...forOthers,
    ].join('\n');
}

/** "0.5 maund", without the kg. */
export function plainQuantity(type: PoultryType, value: number): string {
    const unit = unitFor(type);

    return `${number.format(fromBase(value, unit))} ${UNIT_LABEL[unit]}`;
}

/** "Take 4 maund (152 kg) from Bilal", or "Give ... to Ali". */
export function transferText(transfer: Transfer, tripId: number): string {
    const taking = transfer.to.trip_id === tripId;
    const done = transfer.status === 'done';
    const amount = deliveryQuantity(
        transfer.poultry_type,
        transfer.moved_quantity ?? transfer.quantity,
        transfer.order?.kg_per_maund ?? undefined,
    );

    return taking
        ? `${done ? 'Took' : 'Take'} ${amount} from ${transfer.from.driver}`
        : `${done ? 'Gave' : 'Give'} ${amount} to ${transfer.to.driver}`;
}

/** Who brings the other parts of an order, and who gives for whom. One text a line. */
export function splitTexts(
    order: Order,
): { text: string; tone: 'plain' | 'cover' | 'missing' }[] {
    const { split } = order;

    if (!split) {
        return [];
    }

    const amount = (type: PoultryType, value: number) =>
        deliveryQuantity(
            type,
            value,
            order.items.find((i) => i.poultry_type === type)?.kg_per_maund,
        );

    return [
        ...split.others.map((o) => ({
            tone: 'plain' as const,
            text: `Part ${split.part} of ${split.parts}. ${o.driver ?? 'Another driver'} ${isFinished(o.status) ? 'gave' : 'brings'} ${o.items.map((i) => amount(i.poultry_type, i.quantity)).join(', ')}.`,
        })),
        ...split.gives.map((c) => ({
            tone: 'cover' as const,
            text:
                c.given === null
                    ? `${amount(c.poultry_type, c.quantity)} of this is for ${c.driver ?? 'another driver'}, who was short here. It is not your own loss.`
                    : `You gave ${amount(c.poultry_type, c.given)} for ${c.driver ?? 'another driver'}. It is not your own loss.`,
        })),
        ...split.covered.map((c) => ({
            tone: 'cover' as const,
            text: `${amount(c.poultry_type, c.given ?? c.quantity)} was short here. ${c.driver ?? 'Another driver'} ${c.given === null ? 'brings' : 'gave'} it. The loss stays with your trip.`,
        })),
        ...split.rest.map((r) => ({
            tone: 'missing' as const,
            text: `${amount(r.poultry_type, r.quantity)} is missing. Nobody brings it yet.`,
        })),
    ];
}
