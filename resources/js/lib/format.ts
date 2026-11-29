const full = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 2,
});

/** 1284500 -> "1,284,500" */
export function formatNumber(value: number): string {
    return full.format(value);
}

/** 1284500 -> "1.28M" */
export function formatCompact(value: number): string {
    return compact.format(value);
}

/** 1284500 -> "Rs 1,284,500" */
export function formatRupees(value: number): string {
    return `Rs ${full.format(value)}`;
}

/** 1284500 -> "Rs 1.28M" */
export function formatRupeesCompact(value: number): string {
    return `Rs ${compact.format(value)}`;
}

/** Parse "YYYY-MM-DD" as a local date (avoids the UTC shift of new Date(str)). */
export function parseLocalDate(value: string): Date {
    const [y, m, d] = value.split('-').map(Number);

    return new Date(y, m - 1, d);
}

const twoDecimals = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

/** 520 -> "Rs 520", 518.5 -> "Rs 518.50" */
export function formatRate(value: number): string {
    return `Rs ${Number.isInteger(value) ? full.format(value) : twoDecimals.format(value)}`;
}

const dayLong = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
});
const dayShort = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
});
const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
});

/** "2026-11-29" -> "Sunday 29 November 2026" */
export function formatDayLong(value: string): string {
    return dayLong.format(parseLocalDate(value));
}

/** "2026-11-29" -> "29 Nov" */
export function formatDayShort(value: string): string {
    return dayShort.format(parseLocalDate(value));
}

/** ISO timestamp -> "10:42 AM" */
export function formatTime(value: string): string {
    return time.format(new Date(value));
}
