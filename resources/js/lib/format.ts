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
