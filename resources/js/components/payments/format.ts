import { formatDayShort, parseLocalDate } from '@/lib/format';
import { dateLocale, t } from '@/lib/i18n';

const withYear = new Intl.DateTimeFormat(dateLocale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
});

/** "29 Nov" for this year, "29 Nov 2025" for other years. */
export function formatDate(value: string): string {
    const date = parseLocalDate(value);

    return date.getFullYear() === new Date().getFullYear()
        ? formatDayShort(value)
        : withYear.format(date);
}

/** 0 -> "Today", 1 -> "Yesterday", 12 -> "12 days ago" */
export function daysAgoLabel(days: number): string {
    if (days <= 0) {
        return t('Today');
    }

    return days === 1 ? t('Yesterday') : t(':days days ago', { days });
}
