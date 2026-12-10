import type { LucideIcon } from 'lucide-react';
import { Bird, Drumstick, Egg } from 'lucide-react';
import { t } from '@/lib/i18n';

/**
 * The three things the business buys and sells:
 *   broiler  quoted per maund (40 kg)
 *   breeder  per kg
 *   layer    per piece
 * Quantities and rates always travel in the base unit: kg for broiler and
 * breeder, pieces for layer. A maund is only a way of typing and showing broiler.
 */
export type PoultryType = 'broiler' | 'breeder' | 'layer';
export type Unit = 'kg' | 'maund' | 'piece';

export const KG_PER_MAUND = 40;

export type PoultryInfo = {
    value: PoultryType;
    label: string;
    /** Base unit quantities are stored in. */
    unit: Unit;
    /** Units a person may type for this type. */
    units: Unit[];
    /** The unit vendors quote the rate in: maund, kg or piece. */
    rateUnit: Unit;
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
        units: ['kg', 'maund'],
        rateUnit: 'maund',
        icon: Drumstick,
        chip: 'bg-brand-orange/12 text-brand-orange',
        solid: 'bg-brand-orange text-white border-brand-orange',
        dot: 'bg-brand-orange',
    },
    breeder: {
        value: 'breeder',
        label: t('Breeder'),
        unit: 'kg',
        units: ['kg'],
        rateUnit: 'kg',
        icon: Bird,
        chip: 'bg-brand-blue/12 text-brand-blue dark:text-blue-300',
        solid: 'bg-brand-blue text-white border-brand-blue',
        dot: 'bg-brand-blue dark:bg-blue-400',
    },
    layer: {
        value: 'layer',
        label: t('Layer'),
        unit: 'piece',
        units: ['piece'],
        rateUnit: 'piece',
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

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** 400 -> "400 kg", 25 -> "25 pcs" */
export function formatQty(type: PoultryType, quantity: number | null): string {
    return `${number.format(quantity ?? 0)} ${UNIT_LABEL[POULTRY[type].unit]}`;
}

/** Broiler also shows maunds: "400 kg (10 maund)". */
export function formatQtyLong(
    type: PoultryType,
    quantity: number | null,
): string {
    const base = formatQty(type, quantity);

    if (type !== 'broiler' || !quantity) {
        return base;
    }

    return t(':base (:quantity maund)', {
        base,
        quantity: number.format(quantity / KG_PER_MAUND),
    });
}

/** A quantity typed in `unit`, converted to kg / pieces. */
export function toBase(quantity: number, unit: Unit): number {
    return unit === 'maund' ? quantity * KG_PER_MAUND : quantity;
}

/** "/kg" or "/pc": what a stored (base) rate is per. */
export function rateSuffix(type: PoultryType): string {
    return POULTRY[type].unit === 'piece' ? t('/pc') : t('/kg');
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

/** "/maund", "/kg" or "/pc": what vendors quote this type's rate per. */
export function quoteSuffix(type: PoultryType): string {
    return PER_UNIT[POULTRY[type].rateUnit];
}

/** A stored rate (per kg / per piece) the way vendors quote it: broiler per maund. */
export function toQuote(type: PoultryType, baseRate: number): number {
    return POULTRY[type].rateUnit === 'maund'
        ? Math.round(baseRate * KG_PER_MAUND * 100) / 100
        : baseRate;
}

/** "Al-Noor Farm, Sheikhupura Road": where a pickup is collected, in one line. */
export function farmText(
    farm: { name: string | null; address: string | null } | null | undefined,
): string | null {
    const text = [farm?.name, farm?.address].filter(Boolean).join(', ');

    return text === '' ? null : text;
}
