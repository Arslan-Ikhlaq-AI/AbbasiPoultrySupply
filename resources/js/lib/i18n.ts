export type Locale = 'en' | 'ur';
type Replacements = Record<string, string | number | null | undefined>;

export const LOCALES: { code: Locale; label: string; short: string }[] = [
    { code: 'en', label: 'English', short: 'EN' },
    { code: 'ur', label: 'اردو', short: 'اردو' },
];

/*
| The server writes <html lang dir> from the "locale" cookie. Switching language
| reloads the page, so the language never changes while the app is running and
| t() is safe to call anywhere, including in constants outside components.
*/
export const locale: Locale =
    typeof document !== 'undefined' &&
    document.documentElement.lang.startsWith('ur')
        ? 'ur'
        : 'en';

export const isRtl = locale === 'ur';
export const dir = isRtl ? 'rtl' : 'ltr';

/** For dates and times. Digits stay 1, 2, 3 in both languages. */
export const dateLocale = isRtl ? 'ur-PK-u-nu-latn' : 'en-GB';
export const timeLocale = isRtl ? 'ur-PK-u-nu-latn' : 'en-US';

// Only people using Urdu download the dictionary.
const dictionary: Record<string, string> = isRtl
    ? (await import('../../../lang/ur.json')).default
    : {};

/**
 * Translate a piece of UI text. The key is the English text itself (the same
 * lang/ur.json is used by Laravel's __()), so anything missing shows in English.
 * Placeholders look like ":name".
 */
export function t(text: string, replace?: Replacements): string {
    let result = dictionary[text] ?? text;

    if (replace) {
        // Longest names first, so ":total" does not eat part of ":total_paid".
        for (const name of Object.keys(replace).sort(
            (a, b) => b.length - a.length,
        )) {
            result = result.replaceAll(`:${name}`, String(replace[name] ?? ''));
        }
    }

    return result;
}

/** Remember the language for a year, then reload so every page follows it. */
export function changeLocale(next: Locale): void {
    if (next === locale) {
        return;
    }

    document.cookie = `locale=${next};path=/;max-age=${365 * 24 * 60 * 60};SameSite=Lax`;
    window.location.reload();
}
