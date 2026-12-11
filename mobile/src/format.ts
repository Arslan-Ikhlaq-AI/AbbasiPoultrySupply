import type { OrderStatus, PoultryType, Unit } from './types';

export const KG_PER_MAUND = 40;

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

/** Units a person may type for each type; the first is what the server stores. */
export const UNITS: Record<PoultryType, Unit[]> = {
    broiler: ['kg', 'maund'],
    breeder: ['kg'],
    layer: ['piece'],
};

/**
 * Units for a type. A type this build does not know (the server gained one
 * before the app was updated) falls back to kg instead of crashing the screen.
 */
export function unitsFor(type: string): Unit[] {
    return UNITS[type as PoultryType] ?? ['kg'];
}

/** Label for a type, or the raw value for a type this build does not know. */
export function typeLabel(type: string): string {
    return TYPE_LABEL[type as PoultryType] ?? type;
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function rupees(amount: number): string {
    return `Rs ${number.format(Math.round(amount))}`;
}

/** "400 kg (10 maund)", "40 pcs" */
export function quantity(type: PoultryType, value: number | null): string {
    const amount = value ?? 0;
    const base = `${number.format(amount)} ${UNIT_LABEL[unitsFor(type)[0]]}`;

    return type === 'broiler' && amount > 0
        ? `${base} (${number.format(amount / KG_PER_MAUND)} maund)`
        : base;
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

/** A local date as "2026-12-02". */
export function isoDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "2026-12-02" moved by a number of days. */
export function addDays(date: string, days: number): string {
    const [y, m, d] = date.split('-').map(Number);

    return isoDate(new Date(y, m - 1, d + days));
}

export const METHOD_LABEL: Record<
    'cash' | 'bank' | 'online' | 'cheque',
    string
> = {
    cash: 'Cash',
    online: 'JazzCash / Easypaisa',
    bank: 'Bank',
    cheque: 'Cheque',
};
