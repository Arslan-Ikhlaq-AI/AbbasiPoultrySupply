import type { LucideIcon } from 'lucide-react';
import { Bird, Drumstick, Egg } from 'lucide-react';
import { formatRate } from '@/lib/format';
import { t } from '@/lib/i18n';

/**
 * The three things the business buys and sells:
 *   broiler  dealt in maund (40 kg) only: 10 kg is 0.25 maund
 *   breeder  in kg
 *   layer    in pieces
 * Quantities and rates always travel in the base unit: kg for broiler and
 * breeder, pieces for layer. People type and read them in the trade unit.
 *
 * Broiler loses weight on the way to the customer. The standard is 2 kg per
 * maund: a maund is bought as 40 kg and delivered as 38 kg, and the customer
 * pays for the full maund. Broiler travels at 40 kg per maund everywhere,
 * orders included; only the weight shown for a customer is the lighter one
 * (deliveryWeight, formatDeliveryQty). Some customers get another weight (37,
 * 37.5, 39 kg): it is set on the customer and kept on each order line as
 * `kg_per_maund`, and given to the functions here.
 */
export type PoultryType = 'broiler' | 'breeder' | 'layer';
export type Unit = 'kg' | 'maund' | 'piece';

/** A maund when it is bought, and in every number that travels. */
export const KG_PER_MAUND = 40;

/** A maund of broiler when it is handed to the customer, unless theirs says otherwise. */
export const DELIVERY_KG_PER_MAUND = 38;

/** What may be set for a customer or an order: never more than was bought. */
export const MIN_DELIVERY_KG = 30;
export const MAX_DELIVERY_KG = KG_PER_MAUND;

export type PoultryInfo = {
    value: PoultryType;
    label: string;
    /** Base unit quantities are stored in. */
    unit: Unit;
    /** The unit people deal in, for quantities and rates: maund, kg or piece. */
    tradeUnit: Unit;
    icon: LucideIcon;
    /** Tailwind classes for the soft coloured chip. */
    chip: string;
    /** Tailwind classes for a solid (selected) button. */
    solid: string;
    /** Tailwind background class for a small colour dot. */
    dot: string;
};

export const POULTRY: Record<PoultryType, PoultryInfo> = {
    broiler: {
        value: 'broiler',
        label: t('Broiler'),
        unit: 'kg',
        tradeUnit: 'maund',
        icon: Drumstick,
        chip: 'bg-brand-orange/12 text-brand-orange',
        solid: 'bg-brand-orange text-white border-brand-orange',
        dot: 'bg-brand-orange',
    },
    breeder: {
        value: 'breeder',
        label: t('Breeder'),
        unit: 'kg',
        tradeUnit: 'kg',
        icon: Bird,
        chip: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
        solid: 'bg-brand-blue text-white border-brand-blue',
        dot: 'bg-brand-blue dark:bg-blue-400',
    },
    layer: {
        value: 'layer',
        label: t('Layer'),
        unit: 'piece',
        tradeUnit: 'piece',
        icon: Egg,
        chip: 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300',
        solid: 'bg-emerald-600 text-white border-emerald-600',
        dot: 'bg-emerald-600 dark:bg-emerald-400',
    },
};

export const POULTRY_TYPES: PoultryInfo[] = [
    POULTRY.broiler,
    POULTRY.breeder,
    POULTRY.layer,
];

export const UNIT_LABEL: Record<Unit, string> = {
    kg: t('kg'),
    maund: t('maund'),
    piece: t('pcs'),
};

/** Under a type's name at the top of a column. */
export const UNIT_HEADING: Record<Unit, string> = {
    kg: t('Kg'),
    maund: t('Maund'),
    piece: t('Pieces'),
};

// 3 decimals: one kg is 0.025 maund.
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

/** How many base units (kg / pieces) one trade unit is. */
function factor(type: PoultryType): number {
    return POULTRY[type].tradeUnit === 'maund' ? KG_PER_MAUND : 1;
}

function round(value: number, decimals: number): number {
    return Number(value.toFixed(decimals));
}

/** A stored quantity (kg / pieces) in the trade unit: 10 kg of broiler is 0.25 maund. */
export function toTrade(type: PoultryType, quantity: number): number {
    return round(quantity / factor(type), 5);
}

/** A quantity typed in the trade unit, as it is stored (kg / pieces). */
export function toBase(type: PoultryType, quantity: number): number {
    return round(quantity * factor(type), 2);
}

/** A stored quantity the way people deal: "10 maund" (broiler), "50 kg", "25 pcs". */
export function formatQty(type: PoultryType, quantity: number | null): string {
    return `${number.format(toTrade(type, quantity ?? 0))} ${UNIT_LABEL[POULTRY[type].tradeUnit]}`;
}

/** A stored quantity in kg / pieces: "400 kg", "25 pcs". */
export function formatBaseQty(type: PoultryType, quantity: number): string {
    return `${number.format(quantity)} ${UNIT_LABEL[POULTRY[type].unit]}`;
}

/** Broiler with its weight in kg beside it: "10 maund (400 kg)". */
export function formatQtyLong(
    type: PoultryType,
    quantity: number | null,
): string {
    const text = formatQty(type, quantity);

    return factor(type) === 1 || !quantity
        ? text
        : `${text} (${formatBaseQty(type, quantity)})`;
}

/** What the customer gets on the scale for a stored quantity: 400 of broiler (10 maund) is 380 kg. */
export function deliveryWeight(
    type: PoultryType,
    quantity: number,
    kgPerMaund: number = DELIVERY_KG_PER_MAUND,
): number {
    return type === 'broiler'
        ? round((quantity * kgPerMaund) / KG_PER_MAUND, 2)
        : quantity;
}

/** The other way: kg on the customer's scale as it is stored. 38 kg of broiler is 40 (one maund). */
export function fromDeliveryWeight(
    type: PoultryType,
    weight: number,
    kgPerMaund: number = DELIVERY_KG_PER_MAUND,
): number {
    return type === 'broiler'
        ? round((weight * KG_PER_MAUND) / kgPerMaund, 2)
        : weight;
}

/** Ordered by or delivered to a customer: "10 maund (380 kg)". */
export function formatDeliveryQty(
    type: PoultryType,
    quantity: number | null,
    kgPerMaund: number = DELIVERY_KG_PER_MAUND,
): string {
    return formatWeighedQty(
        type,
        quantity,
        deliveryWeight(type, quantity ?? 0, kgPerMaund),
    );
}

/** The same with a weight that is already known, as for many customers together. */
export function formatWeighedQty(
    type: PoultryType,
    quantity: number | null,
    weight: number,
): string {
    const text = formatQty(type, quantity);

    return factor(type) === 1 || !quantity
        ? text
        : `${text} (${formatBaseQty(type, weight)})`;
}

/**
 * Broiler as maund / kg, "10 / 400", for under a "Maund / Kg" heading
 * (MaundKgHeading). `weight` is the kg to show. Other types keep their unit: "50 kg".
 */
export function formatSlashQty(
    type: PoultryType,
    quantity: number,
    weight: number = quantity,
): string {
    return factor(type) === 1
        ? formatQty(type, quantity)
        : `${number.format(toTrade(type, quantity))} / ${number.format(weight)}`;
}

/** Said where both weights show: "1 maund is 40 kg from the vendor and 38 kg to the customer." */
export function weightRuleText(
    kgPerMaund: number = DELIVERY_KG_PER_MAUND,
): string {
    return t(
        '1 maund of broiler is :bought kg from the vendor and :delivered kg to the customer.',
        { bought: KG_PER_MAUND, delivered: kgPerMaund },
    );
}

/** "per maund", "per kg", "per piece": said under a type's name. */
export const PER_UNIT_LABEL: Record<Unit, string> = {
    maund: t('per maund'),
    kg: t('per kg'),
    piece: t('per piece'),
};

const PER_UNIT: Record<Unit, string> = {
    kg: t('/kg'),
    maund: t('/maund'),
    piece: t('/pc'),
};

/** "/maund", "/kg" or "/pc": what this type's rate is per. */
export function rateSuffix(type: PoultryType): string {
    return PER_UNIT[POULTRY[type].tradeUnit];
}

/** A stored rate (per kg / per piece) the way people deal: broiler per maund. */
export function toTradeRate(type: PoultryType, baseRate: number): number {
    return round(baseRate * factor(type), 2);
}

/** A rate typed per trade unit, as it is stored (per kg / per piece). */
export function toBaseRate(type: PoultryType, rate: number): number {
    return round(rate / factor(type), 4);
}

/** A stored rate as text, without what it is per: "Rs 20,800" for broiler at Rs 520 per kg. */
export function formatTradeRate(type: PoultryType, baseRate: number): string {
    return formatRate(toTradeRate(type, baseRate));
}

/** A stored rate with what it is per: "Rs 20,800/maund", "Rs 410/kg", "Rs 350/pc". */
export function rateText(type: PoultryType, baseRate: number): string {
    return formatTradeRate(type, baseRate) + rateSuffix(type);
}

/** "Al-Noor Farm, Sheikhupura Road": where a pickup is collected, in one line. */
export function farmText(
    farm: { name: string | null; address: string | null } | null | undefined,
): string | null {
    const text = [farm?.name, farm?.address].filter(Boolean).join(', ');

    return text === '' ? null : text;
}
