import type { OrderStatus, Pickup, PoultryType, Unit } from './types';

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
    const amount = value ?? 0;
    const unit = unitFor(type);
    const text = `${number.format(fromBase(amount, unit))} ${UNIT_LABEL[unit]}`;

    return unit === 'maund' && amount > 0
        ? `${text} (${number.format(amount)} kg)`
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
    'cash' | 'bank' | 'online' | 'cheque',
    string
> = {
    cash: 'Cash',
    online: 'JazzCash / Easypaisa',
    bank: 'Bank',
    cheque: 'Cheque',
};
